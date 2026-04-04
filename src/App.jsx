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
  const [verifiedOwner, setVerifiedOwner] = useState(null)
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

  const handleFile = async (file) => {
    setSelectedFile(file || null)
    setVerifiedTimestamp(null)
    setVerifiedOwner(null)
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

  const handleFileChange = (event) => {
    handleFile(event.target.files?.[0])
  }

  const handleDragOver = (e) => {
    e.preventDefault()
  }

  const handleDrop = (e) => {
    e.preventDefault()
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0])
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
      const data = await contract.verifyDocument(fileHash)
      // data[0] is timestamp, data[1] is owner
      const timestamp = data[0]
      const owner = data[1]
      const checkedAt = new Date().toISOString()

      if (timestamp === 0n) {
        setVerifiedTimestamp(null)
        setVerifiedOwner(null)
        addVerificationRecord({
          hash: fileHash,
          found: false,
          blockchainTimestamp: 0,
          owner: null,
          checkedAt,
          chainId: networkStatus.chainId || 'unknown',
        })
        setStatus('No blockchain record found for this hash yet.')
        return
      }

      const timestampNumber = Number(timestamp)
      setVerifiedTimestamp(timestampNumber)
      setVerifiedOwner(owner)
      addVerificationRecord({
        hash: fileHash,
        found: true,
        blockchainTimestamp: timestampNumber,
        owner,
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

  return (
    <main className="min-h-screen px-4 py-8 sm:px-8">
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
          <div
            className="block rounded-lg border-2 border-dashed border-slate-300 bg-white p-6 text-center transition hover:border-amber-500"
            onDragOver={handleDragOver}
            onDrop={handleDrop}
          >
            <span className="mb-2 block text-sm font-semibold text-slate-700">Upload or Drag & Drop file</span>
            <input
              type="file"
              onChange={handleFileChange}
              className="mx-auto block w-full max-w-xs cursor-pointer text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
            />
            {selectedFile && (
              <p className="mt-4 text-xs font-medium text-amber-600">Selected: {selectedFile.name}</p>
            )}
          </div>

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
          {verifiedTimestamp && (
            <div className="space-y-1">
              <p className="text-sm font-medium text-emerald-700">
                Timestamp: {verifiedTimestamp} ({formattedTimestamp})
              </p>
              {verifiedOwner && (
                <p className="text-xs text-slate-700">
                  Notarized by: <span className="font-mono">{verifiedOwner}</span>
                </p>
              )}
            </div>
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
                    <th className="px-2 py-2 font-semibold">Owner</th>
                    <th className="px-2 py-2 font-semibold">Checked At</th>
                  </tr>
                </thead>
                <tbody>
                  {verificationHistory.map((item, index) => (
                    <tr key={`${item.hash}-${item.checkedAt}-${index}`} className="border-b border-slate-900">
                      <td className="px-2 py-2 font-mono text-slate-200">{shortHash(item.hash)}</td>
                      <td
                        className={`px-2 py-2 font-semibold ${item.found ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                      >
                        {item.found ? 'Found' : 'Not Found'}
                      </td>
                      <td className="px-2 py-2 text-slate-300">
                        {item.blockchainTimestamp
                          ? new Date(item.blockchainTimestamp * 1000).toLocaleString()
                          : '-'}
                      </td>
                      <td className="px-2 py-2 text-slate-400 font-mono">
                        {item.owner ? shortAddress(item.owner) : '-'}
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
    </main>
  )
}

export default App
