# Bit-Verify - Local Setup and Testing Guide

This guide explains exactly how to run Bit-Verify locally, what to put in each directory/file, and how to test the complete flow end-to-end.

## 1. Run the Application Locally

Open a terminal in this project directory:

```text
C:/Users/HP/Blockchain_Assignment/bit-verify
```

Install dependencies (first-time setup only):

```bash
npm install
```

Start development server:

```bash
npm run dev
```

Open the URL shown in terminal (usually):

```text
http://localhost:5173
```

## 2. Production Build (Optional Check)

Build production bundle:

```bash
npm run build
```

Preview production build:

```bash
npm run preview
```

## 3. What Goes In Which Directory

Use this structure and file purpose map:

```text
bit-verify/
	contracts/
		BitVerify.sol              -> Solidity smart contract source
	src/
		config/
			contract.js              -> Contract address, ABI, Rootstock network config
		App.jsx                    -> Main UI + wallet + hashing + notarize + verify logic
		index.css                  -> Tailwind imports + global styles
		main.jsx                   -> React app entry point
	public/                      -> Static assets (optional)
	tailwind.config.js           -> Tailwind content scanning setup
	postcss.config.js            -> PostCSS setup for Tailwind
	package.json                 -> Scripts and dependencies
```

## 4. Blockchain Setup (One-Time Configuration)

1. Deploy smart contract with Remix IDE.
2. Source file to deploy is [contracts/BitVerify.sol](contracts/BitVerify.sol).
3. Copy deployed contract address after deployment.
4. Open [src/config/contract.js](src/config/contract.js).
5. Replace the placeholder value:

```js
export const CONTRACT_ADDRESS = 'PASTE_YOUR_DEPLOYED_CONTRACT_ADDRESS_HERE'
```

6. ABI placement:
The file already contains ABI for this exact contract. Keep it as-is unless you changed the contract.

If you changed the contract in Remix, copy ABI from Remix and replace the `CONTRACT_ABI` array in [src/config/contract.js](src/config/contract.js).

## 5. MetaMask Rootstock Testnet Configuration

Add this network in MetaMask:

- Network Name: Rootstock Testnet
- RPC URL: https://public-node.testnet.rsk.co
- Chain ID: 31
- Currency Symbol: tRBTC

Then get test funds:

1. Copy your wallet address from MetaMask.
2. Request tRBTC from Rootstock Testnet faucet.
3. Wait for tokens to arrive before notarizing.

## 6. End-to-End Testing Flow

1. Open app in browser.
2. Click Connect Wallet and approve MetaMask.
3. Check network indicator:
- Green badge = correct network (Rootstock Testnet)
- Red badge = wrong chain (switch network in MetaMask)
4. Upload any file.
5. Confirm SHA-256 hash appears.
6. Click Copy Hash and verify paste works.
7. Click Notarize and approve transaction.
8. Wait for success message + tx hash link.
9. Click Copy Tx Hash and verify paste works.
10. Re-upload the same file.
11. Click Verify.
12. Confirm blockchain timestamp is shown.
13. Check local history panel:
- record should show Found with timestamp
14. Upload a different file and click Verify.
15. Confirm Not Found appears and is recorded in history.

## 7. Quick Success Checklist

- Wallet connects successfully
- File hash is generated after upload
- Notarization transaction is mined
- Verification returns correct timestamp for same file
- History panel updates and persists recent checks
- Copy Hash and Copy Tx Hash buttons work
- Network badge turns red on wrong chain

## 8. Troubleshooting

Issue: Wallet not detected

- Install MetaMask extension and refresh browser

Issue: Incorrect network

- Switch MetaMask to Rootstock Testnet

Issue: Notarization fails immediately

- Confirm address in [src/config/contract.js](src/config/contract.js) is correct and deployed on chain 31

Issue: Verification always Not Found

- Verify you used the exact same file bytes (no edits/renames with content change)

Issue: Transaction rejected

- Ensure wallet has enough tRBTC for gas

## 9. Notes

- Only SHA-256 hashes are stored on-chain, never full files
- This preserves privacy and keeps gas/storage low
- Any file content change produces a different hash

## 10. Team Deployment Compatibility (Important)

Yes, this project works across different laptops.

If your teammate deploys the contract from Remix, you can still run the frontend locally on your own laptop and interact with the same contract.

Required conditions:

1. Teammate deploys on Rootstock Testnet (Chain ID 31), not a local chain.
2. You update [src/config/contract.js](src/config/contract.js) with the deployed CONTRACT_ADDRESS.
3. CONTRACT_ABI in [src/config/contract.js](src/config/contract.js) matches the deployed contract.
4. You run frontend locally using npm run dev.
5. Your MetaMask is on Rootstock Testnet and has enough tRBTC.

Why this works:

- Frontend and deployment can be on different machines.
- Blockchain is shared, so both teammates interact with the same on-chain contract.

Quick sanity check:

1. Teammate sends contract address and ABI.
2. You update [src/config/contract.js](src/config/contract.js).
3. Start app and click Connect Wallet.
4. Upload file, notarize, then verify.
5. If timestamp appears, integration is correct.

Teammate handoff checklist (copy-paste):

Please send me these 5 items after deployment:

1. Deployed Contract Address (Rootstock Testnet)
2. Contract ABI JSON
3. Transaction hash of deployment
4. Confirmation that chain ID used was 31
5. Screenshot of Remix deployed contracts section
