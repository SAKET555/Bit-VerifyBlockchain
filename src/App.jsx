import { useEffect, useMemo, useState } from 'react'
import CryptoJS from 'crypto-js'
import { ethers } from 'ethers'
import { CONTRACT_ABI, CONTRACT_ADDRESS, RSK_TESTNET } from './config/contract'

const EXPLORER_BASE_URL = 'https://explorer.testnet.rootstock.io/tx/'
const LOCAL_HISTORY_KEY = 'bit_verify_recent_verifications'

const shortAddress = (address) =>
  address ? `${address.slice(0, 6)}...${address.slice(-4)}` : ''

const shortHash = (hash) => (hash ? `${hash.slice(0, 10)}...${hash.slice(-8)}` : '')

const mapChainName = (chainIdHex) => {
  if (!chainIdHex) return 'Unknown network'
  if (chainIdHex === '0x1f') return 'Rootstock Testnet'
  if (chainIdHex === '0x1e') return 'Rootstock Mainnet'
  if (chainIdHex === '0x1') return 'Ethereum Mainnet'
  return `Chain ${Number.parseInt(chainIdHex, 16)}`
}

function App() {
  const [activePage, setActivePage] = useState('notary')
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileHash, setFileHash] = useState('')
  const [walletAddress, setWalletAddress] = useState('')
  const [status, setStatus] = useState('Upload a file to generate its SHA-256 hash.')
  const [error, setError] = useState('')
  const [txHash, setTxHash] = useState('')
  const [isHashing, setIsHashing] = useState(false)
  const [isNotarizing, setIsNotarizing] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  const [verifiedTimestamp, setVerifiedTimestamp] = useState(null)
  const [verifiedNotarizer, setVerifiedNotarizer] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [networkStatus, setNetworkStatus] = useState({
    chainId: '',
    chainName: 'No wallet detected',
    isCorrect: false,
  })
  const [verificationHistory, setVerificationHistory] = useState([])

  const formattedTimestamp = useMemo(() => {
    if (!verifiedTimestamp) return ''
    return new Date(verifiedTimestamp * 1000).toLocaleString()
  }, [verifiedTimestamp])

  const networkBadgeClass = networkStatus.isCorrect
    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
    : 'bg-red-50 text-red-700 border-red-300'

  const refreshNetworkStatus = async () => {
    if (!window.ethereum) {
      setNetworkStatus({
        chainId: '',
        chainName: 'No wallet detected',
        isCorrect: false,
      })
      return
    }

    try {
      const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' })
      setNetworkStatus({
        chainId: chainIdHex,
        chainName: mapChainName(chainIdHex),
        isCorrect: chainIdHex === '0x1f',
      })
    } catch {
      setNetworkStatus({
        chainId: '',
        chainName: 'Network check failed',
        isCorrect: false,
      })
    }
  }

  const saveHistory = (nextHistory) => {
    setVerificationHistory(nextHistory)
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(nextHistory))
  }

  const addVerificationRecord = (record) => {
    const next = [record, ...verificationHistory].slice(0, 8)
    saveHistory(next)
  }

  const copyText = async (value, label) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopyMessage(`${label} copied`)
      window.setTimeout(() => setCopyMessage(''), 1800)
    } catch {
      setError('Copy failed. Your browser may block clipboard access.')
    }
  }

  useEffect(() => {
    const stored = localStorage.getItem(LOCAL_HISTORY_KEY)
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setVerificationHistory(parsed)
        }
      } catch {
        localStorage.removeItem(LOCAL_HISTORY_KEY)
      }
    }

    refreshNetworkStatus()

    if (!window.ethereum) return

    const handleChainChanged = () => {
      refreshNetworkStatus()
    }

    window.ethereum.on('chainChanged', handleChainChanged)

    return () => {
      window.ethereum?.removeListener('chainChanged', handleChainChanged)
    }
  }, [])

  const readAndHashFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = (event) => {
        try {
          const bytes = new Uint8Array(event.target.result)
          const wordArray = CryptoJS.lib.WordArray.create(bytes)
          const hash = CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex)
          resolve(`0x${hash}`)
        } catch (hashError) {
          reject(hashError)
        }
      }

      reader.onerror = () => reject(new Error('Unable to read this file.'))
      reader.readAsArrayBuffer(file)
    })

  const ensureWalletInstalled = () => {
    if (!window.ethereum) {
      throw new Error('MetaMask is not installed. Install it to continue.')
    }
  }

  const getProvider = () => {
    ensureWalletInstalled()
    return new ethers.BrowserProvider(window.ethereum)
  }

  const ensureRootstockNetwork = async (provider) => {
    const chainIdHex = await provider.send('eth_chainId', [])
    if (chainIdHex === '0x1f') return

    try {
      await provider.send('wallet_switchEthereumChain', [{ chainId: '0x1f' }])
    } catch (switchError) {
      if (switchError.code === 4902) {
        await provider.send('wallet_addEthereumChain', [RSK_TESTNET])
        await refreshNetworkStatus()
        return
      }
      throw new Error('Please switch MetaMask to Rootstock Testnet.')
    }

    await refreshNetworkStatus()
  }

  const connectWallet = async () => {
    try {
      setError('')
      const provider = getProvider()
      await provider.send('eth_requestAccounts', [])
      await ensureRootstockNetwork(provider)

      const signer = await provider.getSigner()
      const address = await signer.getAddress()
      setWalletAddress(address)
      await refreshNetworkStatus()
      setStatus('Wallet connected. You can notarize your file hash now.')
    } catch (connectError) {
      setError(connectError.message || 'Failed to connect wallet.')
    }
  }

  const getContract = async (needsSigner) => {
    const provider = getProvider()
    await ensureRootstockNetwork(provider)

    if (needsSigner) {
      const signer = await provider.getSigner()
      return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer)
    }

    return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider)
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    setSelectedFile(file || null)
    setVerifiedTimestamp(null)
    setVerifiedNotarizer('')
    setTxHash('')
    setError('')

    if (!file) {
      setFileHash('')
      setStatus('Upload a file to generate its SHA-256 hash.')
      return
    }

    try {
      setIsHashing(true)
      setStatus('Hashing file in browser...')
      const hash = await readAndHashFile(file)
      setFileHash(hash)
      setStatus('Hash generated. You can notarize or verify this document hash.')
    } catch (hashError) {
      setError(hashError.message || 'Failed to hash file.')
      setFileHash('')
    } finally {
      setIsHashing(false)
    }
  }

  const notarizeDocument = async () => {
    if (!fileHash) {
      setError('Please upload a file first.')
      return
    }

    try {
      setIsNotarizing(true)
      setError('')
      setStatus('Sending transaction for notarization...')

      const contract = await getContract(true)
      const tx = await contract.notarizeDocument(fileHash)
      setTxHash(tx.hash)

      await tx.wait()
      setStatus('Notarization successful. Hash is now stored on Rootstock Testnet.')
    } catch (notarizeError) {
      setError(notarizeError.reason || notarizeError.message || 'Notarization failed.')
    } finally {
      setIsNotarizing(false)
    }
  }

  const verifyDocument = async () => {
    if (!fileHash) {
      setError('Please upload a file first.')
      return
    }

    try {
      setIsVerifying(true)
      setError('')
      setStatus('Checking blockchain record...')

      const contract = await getContract(false)
      const [timestamp, notarizer] = await contract.verifyDocument(fileHash)
      const checkedAt = new Date().toISOString()

      if (timestamp === 0n) {
        setVerifiedTimestamp(null)
        setVerifiedNotarizer('')
        addVerificationRecord({
          hash: fileHash,
          found: false,
          blockchainTimestamp: 0,
          checkedAt,
          chainId: networkStatus.chainId || 'unknown',
        })
        setStatus('No blockchain record found for this hash yet.')
        return
      }

      const timestampNumber = Number(timestamp)
      if (!Number.isFinite(timestampNumber) || timestampNumber <= 0) {
        setVerifiedTimestamp(null)
        setVerifiedNotarizer('')
        addVerificationRecord({
          hash: fileHash,
          found: false,
          blockchainTimestamp: 0,
          checkedAt,
          chainId: networkStatus.chainId || 'unknown',
        })
        setStatus('No blockchain record found for this hash yet.')
        return
      }
      setVerifiedTimestamp(timestampNumber)
      setVerifiedNotarizer(notarizer)
      addVerificationRecord({
        hash: fileHash,
        found: true,
        blockchainTimestamp: timestampNumber,
        checkedAt,
        chainId: networkStatus.chainId || 'unknown',
      })
      setStatus('Document is verified on-chain.')
    } catch (verifyError) {
      setError(verifyError.reason || verifyError.message || 'Verification failed.')
    } finally {
      setIsVerifying(false)
    }
  }

  const renderAuth = (mode) => {
    const isSignup = mode === 'signup'
    return (
      <section className="relative mx-auto grid max-w-5xl gap-8 overflow-hidden rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-2xl backdrop-blur sm:p-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-emerald-200/60 blur-3xl" />
        <div className="absolute -bottom-24 left-4 h-64 w-64 rounded-full bg-amber-200/70 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-6">
          <p className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-600">Bit-Verify</p>
          <h2 className="text-3xl font-bold text-slate-900 sm:text-4xl">
            {isSignup ? 'Create your access pass' : 'Welcome back to Bit-Verify'}
          </h2>
          <p className="text-sm text-slate-600 sm:text-base">
            {isSignup
              ? 'Join the workspace to track notarizations, keep verification history, and manage your documents.'
              : 'Sign in to continue notarizing and verifying your documents on Rootstock Testnet.'}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                title: 'Proof snapshots',
                body: 'Instantly confirm when a document was notarized and who verified it.',
              },
              {
                title: 'Secure history',
                body: 'Keep a private log of your recent verifications and hashes.',
              },
              {
                title: 'Fast reviews',
                body: 'Check on-chain status in seconds with lightweight verification.',
              },
              {
                title: 'Testnet ready',
                body: 'Everything runs on Rootstock Testnet with free tRBTC.',
              },
            ].map((item, index) => (
              <div
                key={item.title}
                className={`rounded-2xl border border-slate-200 bg-white/80 p-4 shadow-sm fade-rise stagger-${index + 1}`}
              >
                <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                <p className="mt-2 text-xs text-slate-600">{item.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
                {isSignup ? 'New account' : 'Member login'}
              </p>
              <h3 className="mt-2 text-2xl font-bold text-slate-900">
                {isSignup ? 'Sign up' : 'Sign in'}
              </h3>
            </div>
            <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
              Rootstock
            </span>
          </div>

          <form className="space-y-4">
            {isSignup && (
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Full name
                </label>
                <input
                  type="text"
                  placeholder="Aisha Patel"
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email</label>
              <input
                type="email"
                placeholder="you@bitverify.app"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Password</label>
              <input
                type="password"
                placeholder="••••••••"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
              />
            </div>
            {isSignup && (
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Confirm password
                </label>
                <input
                  type="password"
                  placeholder="••••••••"
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 rounded border-slate-300" />
                {isSignup ? 'Send me product updates' : 'Remember me'}
              </label>
              <button type="button" className="font-semibold text-slate-700">
                {isSignup ? 'Need help?' : 'Reset password'}
              </button>
            </div>

            <button
              type="button"
              className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              {isSignup ? 'Create account' : 'Sign in'}
            </button>
            <button
              type="button"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Continue with wallet
            </button>
          </form>

          <p className="mt-6 text-xs text-slate-500">
            {isSignup ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => setActivePage(isSignup ? 'login' : 'signup')}
              className="font-semibold text-amber-600"
            >
              {isSignup ? 'Sign in' : 'Sign up'}
            </button>
          </p>
        </div>
      </section>
    )
  }

  return (
    <main className="min-h-screen px-4 py-8 sm:px-8">
      <header className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-sm font-semibold text-white">
            BV
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-500">
              Bit-Verify
            </p>
            <p className="text-sm text-slate-600">Bitcoin-secured document notarization</p>
          </div>
        </div>
        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'notary', label: 'Notary' },
            { id: 'login', label: 'Login' },
            { id: 'signup', label: 'Sign up' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
                activePage === item.id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>
      {activePage === 'notary' ? (
        <section className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white/90 p-6 shadow-xl backdrop-blur sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-600">
            Bit-Verify • Rootstock Testnet
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">
            Bitcoin-Secured Document Notary
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Upload any file, create a SHA-256 hash in your browser, and notarize it on
            Rootstock Testnet.
          </p>

          <div className="mt-6 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Wallet
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900">
                {walletAddress ? shortAddress(walletAddress) : 'Not connected'}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Network
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-1 text-xs font-semibold ${networkBadgeClass}`}
                >
                  {networkStatus.chainName}
                </span>
                <span className="text-xs text-slate-500">
                  {networkStatus.chainId ? `(${networkStatus.chainId})` : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-slate-700">Upload file</span>
              <input
                type="file"
                onClick={(event) => {
                  event.target.value = ''
                }}
                onChange={handleFileChange}
                className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-700"
              />
            </label>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">SHA-256 Hash</p>
                <button
                  type="button"
                  onClick={() => copyText(fileHash, 'Hash')}
                  disabled={!fileHash}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Copy Hash
                </button>
              </div>
              <p className="mt-2 break-all font-mono text-xs text-slate-800 sm:text-sm">
                {isHashing ? 'Hashing...' : fileHash || 'No hash generated yet.'}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={connectWallet}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              Connect Wallet
            </button>
            <button
              type="button"
              onClick={notarizeDocument}
              disabled={isNotarizing || isHashing || !selectedFile}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isNotarizing ? 'Notarizing...' : 'Notarize'}
            </button>
            <button
              type="button"
              onClick={verifyDocument}
              disabled={isVerifying || isHashing || !selectedFile}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isVerifying ? 'Verifying...' : 'Verify'}
            </button>
          </div>

          <div className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm text-slate-700">{status}</p>
            {copyMessage && <p className="text-xs font-medium text-emerald-700">{copyMessage}</p>}
            {error && <p className="text-sm font-medium text-red-600">{error}</p>}
            {txHash && (
              <div className="space-y-2">
                <p className="text-xs text-slate-600">
                  Transaction:{' '}
                  <a
                    href={`${EXPLORER_BASE_URL}${txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-700 underline"
                  >
                    {txHash}
                  </a>
                </p>
                <button
                  type="button"
                  onClick={() => copyText(txHash, 'Transaction hash')}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  Copy Tx Hash
                </button>
              </div>
            )}
            {verifiedTimestamp !== null && (
              <p className="text-sm font-medium text-emerald-700">
                Timestamp: {verifiedTimestamp} ({formattedTimestamp})
              </p>
            )}
            {verifiedNotarizer && (
              <p className="text-xs text-slate-600">Notarized by: {shortAddress(verifiedNotarizer)}</p>
            )}
          </div>

          <section className="mt-6 rounded-xl border border-slate-900 bg-slate-950 p-4 text-slate-100">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                Verification History (Local)
              </h2>
              <button
                type="button"
                onClick={() => saveHistory([])}
                disabled={verificationHistory.length === 0}
                className="rounded-md border border-slate-700 px-2 py-1 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Clear
              </button>
            </div>

            {verificationHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No local verification records yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="px-2 py-2 font-semibold">Hash</th>
                      <th className="px-2 py-2 font-semibold">Result</th>
                      <th className="px-2 py-2 font-semibold">Timestamp</th>
                      <th className="px-2 py-2 font-semibold">Checked At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verificationHistory.map((item, index) => (
                      <tr
                        key={`${item.hash}-${item.checkedAt}-${index}`}
                        className="border-b border-slate-900"
                      >
                        <td className="px-2 py-2 font-mono text-slate-200">{shortHash(item.hash)}</td>
                        <td
                          className={`px-2 py-2 font-semibold ${
                            item.found ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {item.found ? 'Found' : 'Not Found'}
                        </td>
                        <td className="px-2 py-2 text-slate-300">
                          {item.blockchainTimestamp
                            ? new Date(item.blockchainTimestamp * 1000).toLocaleString()
                            : '-'}
                        </td>
                        <td className="px-2 py-2 text-slate-400">
                          {new Date(item.checkedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </section>
      ) : (
        renderAuth(activePage)
      )}
    </main>
  )
}

export default App
