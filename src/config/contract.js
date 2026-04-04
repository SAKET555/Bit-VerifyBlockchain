export const CONTRACT_ADDRESS = 'PASTE_YOUR_DEPLOYED_CONTRACT_ADDRESS_HERE'

export const CONTRACT_ABI = [
  {
    inputs: [
      {
        internalType: 'bytes32',
        name: 'fileHash',
        type: 'bytes32',
      },
    ],
    name: 'notarizeDocument',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      {
        internalType: 'bytes32',
        name: 'fileHash',
        type: 'bytes32',
      },
    ],
    name: 'verifyDocument',
    outputs: [
      {
        internalType: 'uint256',
        name: '',
        type: 'uint256',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
]

export const RSK_TESTNET = {
  chainId: '0x1f',
  chainName: 'Rootstock Testnet',
  nativeCurrency: {
    name: 'tRBTC',
    symbol: 'tRBTC',
    decimals: 18,
  },
  rpcUrls: ['https://public-node.testnet.rsk.co'],
  blockExplorerUrls: ['https://explorer.testnet.rootstock.io'],
}
