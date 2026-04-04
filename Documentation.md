# Bit-Verify Documentation

## 1. Executive Overview

Bit-Verify is a web-based document notarization platform that creates a tamper-evident proof of existence for digital files.

In simple terms:
- A user uploads a file.
- The browser generates a cryptographic fingerprint (SHA-256 hash).
- That fingerprint is anchored on Rootstock Testnet using a smart contract.
- Later, the same file can be uploaded again to verify whether it was previously notarized and when.

This system does **not** store the actual file on-chain. It stores only a hash, which protects privacy and significantly reduces blockchain storage cost.

## 2. Problem This Solves

Many workflows need proof that a document existed at a specific time, for example:
- Legal drafts
- Academic records
- Medical reports
- Procurement/tender files
- Intellectual property drafts

Traditional timestamping methods can be altered or disputed. Bit-Verify uses a blockchain ledger, which is immutable by design, to strengthen trust and non-repudiation.

## 3. High-Level System Architecture

Bit-Verify follows a 2-layer architecture:

1. Frontend Layer (Client-Side Web App)
- Built with React (Vite)
- Handles file upload, hashing, wallet connection, and UI
- Communicates with blockchain using ethers.js

2. Blockchain Layer (Smart Contract)
- Solidity contract deployed on Rootstock Testnet
- Maintains mapping from `fileHash -> timestamp`
- Exposes functions for notarization and verification

Data flow is intentionally minimal: browser computes hash locally, then only hash is sent to chain.

## 4. Technology Stack and Why It Was Chosen

### Frontend
- React + Vite: fast development and simple component model
- Tailwind CSS: utility-first styling for clean and maintainable UI
- ethers.js: standard EVM interaction library for wallets/contracts
- crypto-js: deterministic SHA-256 hashing in browser runtime

### Blockchain
- Solidity: EVM smart contract language
- Rootstock Testnet (Chain ID 31): free test environment, Bitcoin-secured ecosystem alignment
- MetaMask: wallet provider and transaction signer

## 5. Project Structure and Responsibilities

- `contracts/BitVerify.sol`
  - Smart contract source code
  - Defines storage model and blockchain functions

- `src/App.jsx`
  - Main application logic
  - File input handling
  - SHA-256 generation
  - MetaMask connection and chain checks
  - Notarize/verify transaction flow
  - Local verification history panel

- `src/config/contract.js`
  - Contract deployment address (`CONTRACT_ADDRESS`)
  - Contract ABI (`CONTRACT_ABI`)
  - Rootstock network metadata (`RSK_TESTNET`)

- `src/index.css`
  - Tailwind imports + global visual theme

- `README.md`
  - Setup, deployment, troubleshooting, and test instructions

## 6. How the Website Works (Step-by-Step)

### Step A: User Uploads a File
The file is selected through the upload control in the UI.

### Step B: Browser Generates SHA-256 Hash
The app reads binary bytes from the selected file and calculates SHA-256 using crypto-js.

Technical note:
- Output is a 32-byte digest represented in hexadecimal.
- It is normalized as a `0x...` string to match `bytes32` formatting used by Solidity.

### Step C: Wallet Connection
When user clicks Connect Wallet:
- App requests account access from MetaMask.
- App checks active chain ID.
- If needed, app switches/adds Rootstock Testnet configuration.

### Step D: Notarization Transaction
When user clicks Notarize:
- App invokes smart contract function `notarizeDocument(fileHash)`.
- MetaMask asks user to sign and pay testnet gas (tRBTC).
- After mining confirmation, hash is permanently linked to block timestamp.

### Step E: Verification Query
When user clicks Verify:
- App calls view function `verifyDocument(fileHash)`.
- If response is `0`, no record exists.
- If response is non-zero, that value is Unix timestamp of notarization.

### Step F: Local Verification History
The app stores recent verify results in browser localStorage.

This is local-only telemetry and includes:
- Hash (shortened in UI)
- Result (Found/Not Found)
- Blockchain timestamp (if found)
- Check timestamp (local time)

## 6.1 Trigger-to-Action Workflow (What Happens Internally)

This section explains the exact runtime workflow when a user triggers each action in the UI.

### Trigger 1: User opens the website

What happens in sequence:

1. React initializes the main component state (hash, wallet, status, loading flags).
2. App attempts to load previous verification history from browser localStorage.
3. App checks whether wallet provider exists (`window.ethereum`).
4. App reads current chain ID (if available) and updates the network badge:
- Green: Rootstock Testnet
- Red: wrong chain or no wallet
5. App subscribes to `chainChanged` events so UI updates immediately when user switches networks.

### Trigger 2: User selects a file (Upload)

What happens in sequence:

1. File input change event is fired.
2. App captures selected file object.
3. App resets previous verification output and old tx hash state.
4. Browser reads file as binary ArrayBuffer.
5. Binary bytes are converted into crypto-js WordArray.
6. SHA-256 hash is computed.
7. Result is normalized to `0x` + 64 hex characters.
8. UI displays hash and enables notarize/verify actions.

If read/hash fails:
- Error message is shown.
- Hash state is cleared to avoid invalid transaction attempts.

### Trigger 3: User clicks Connect Wallet

What happens in sequence:

1. App checks if MetaMask exists.
2. App requests account access (`eth_requestAccounts`).
3. App checks current chain ID.
4. If chain is not Rootstock Testnet:
- App attempts `wallet_switchEthereumChain`.
- If chain not configured, app attempts `wallet_addEthereumChain` using Rootstock config.
5. App fetches signer and active wallet address.
6. UI updates connected wallet display and connection status text.

If user rejects wallet request or switch:
- Error state is shown in status panel.

### Trigger 4: User clicks Notarize

What happens in sequence:

1. App validates hash exists.
2. App creates contract instance with signer (write mode).
3. App calls smart contract method `notarizeDocument(fileHash)`.
4. MetaMask opens confirmation popup.
5. User signs transaction and pays testnet gas.
6. App receives pending transaction hash and displays it.
7. App waits for transaction mining confirmation (`tx.wait()`).
8. On success, UI shows notarization success state.

If contract rejects (duplicate hash, wrong network, user reject):
- Error reason is captured and displayed.

### Trigger 5: User clicks Verify

What happens in sequence:

1. App validates hash exists.
2. App creates contract instance in read mode (provider only).
3. App calls `verifyDocument(fileHash)`.
4. Contract returns timestamp:
- `0` means not notarized
- non-zero means notarized Unix timestamp
5. App converts non-zero Unix timestamp into human-readable date/time.
6. App updates verification status panel.
7. App writes verification record into local history and persists to localStorage.

History record fields:
- hash
- found/not found
- blockchainTimestamp
- checkedAt (local action time)
- chainId

### Trigger 6: User clicks Copy Hash / Copy Tx Hash

What happens in sequence:

1. App uses browser Clipboard API (`navigator.clipboard.writeText`).
2. Selected value is copied to clipboard.
3. UI shows short success feedback message.
4. Feedback auto-clears after a short timeout.

If clipboard access is blocked by browser permissions:
- Error message is shown to user.

### Trigger 7: User clicks Clear in history panel

What happens in sequence:

1. App sets local history state to empty array.
2. App overwrites localStorage history key with empty data.
3. History table immediately refreshes to empty-state message.

### Trigger 8: User switches network manually in MetaMask

What happens in sequence:

1. MetaMask emits `chainChanged` event.
2. App listener receives event and re-checks chain ID.
3. Network badge state is recalculated.
4. UI immediately updates color and chain label.

This real-time listener prevents stale network state and reduces wrong-chain transactions.

## 7. Smart Contract Logic

The contract uses a mapping:
- key: `bytes32 fileHash`
- value: `uint256 notarizedAt` (Unix timestamp)

Core functions:

1. `notarizeDocument(bytes32 fileHash)`
- Validates hash is not empty (`bytes32(0)`)
- Prevents duplicate notarization of same hash
- Stores `block.timestamp`
- Emits `DocumentNotarized` event

2. `verifyDocument(bytes32 fileHash) -> uint256`
- Returns stored timestamp
- Returns 0 if hash has never been notarized

Security and integrity characteristics:
- Immutable timestamp once mined
- Duplicate prevention for same hash
- Transparent and auditable on explorer

## 8. Network Awareness and UX Safety

The UI includes a dynamic network badge:
- Green state: correct network (Rootstock Testnet)
- Red state: wrong network or wallet not detected

Why this matters:
- Prevents accidental transactions on wrong chain
- Improves user confidence and operational safety

## 9. Copy Utilities and Usability

Two one-click copy actions are implemented:
- Copy Hash
- Copy Transaction Hash

This reduces manual errors and helps users:
- Share proof values quickly
- Paste tx hash into explorer
- Keep records in reports/forms

## 10. Privacy Model

Bit-Verify follows a hash-only privacy approach:
- Original file content remains on user device
- No on-chain raw document storage
- No backend database storing user files

Important implication:
- If file content changes by even 1 bit, hash changes completely (avalanche effect).
- Therefore, verification requires the exact same file bytes.

## 11. Current Scope vs Future Scope

### Current Scope (Implemented)
- File upload
- SHA-256 hashing in browser
- MetaMask integration
- Rootstock chain check/switch
- Notarize and verify contract calls
- Transaction link output
- Local verification history panel

### Future Scope (Possible Enhancements)
- Multi-document dashboard with filtering
- Wallet-authenticated user session analytics
- Exportable PDF certificate of notarization
- Batch notarization for multiple files
- Mainnet deployment readiness hardening

## 12. How We Implemented Everything (Build Narrative)

1. Initialized React app with Vite.
2. Added Tailwind and base design system.
3. Wrote Solidity contract for hash-to-timestamp mapping.
4. Added contract config module for address, ABI, network constants.
5. Implemented browser-side SHA-256 generation.
6. Integrated MetaMask using ethers BrowserProvider.
7. Added Rootstock Testnet auto-detection and network switching.
8. Implemented notarization transaction workflow with loading and error states.
9. Implemented verification query workflow with human-readable timestamp conversion.
10. Added local admin-style verification history (localStorage-backed).
11. Added copy-to-clipboard buttons for hash and tx hash.
12. Validated project using lint and production build.

## 13. Non-Technical Summary

Bit-Verify acts like a digital notary stamp:
- It does not keep your actual document.
- It stores a unique fingerprint of your document on blockchain.
- If you upload the same document later, it can prove when it was first notarized.

This combines user privacy, cryptographic integrity, and blockchain immutability in one beginner-friendly web interface.

## 14. Operational Requirements Checklist

For full blockchain functionality, user must have:
- MetaMask installed in browser
- Rootstock Testnet configured (Chain ID 31)
- tRBTC test tokens for gas
- Correct contract address in `src/config/contract.js`

Without MetaMask:
- Hashing UI still works
- Blockchain notarization/verification cannot execute

## 15. Conclusion

Bit-Verify demonstrates a practical blockchain notary workflow with a clean architecture:
- Local cryptographic hashing
- Decentralized timestamp anchoring
- Deterministic verification
- User-centric interface with safety indicators

It is simple enough for beginners to run, while still aligned with professional engineering concepts such as immutability, deterministic hashing, non-repudiation, and trust minimization.

## 16. UI State Model (Internal)

The frontend maintains explicit runtime state variables to keep UI deterministic and user-friendly.

Primary state groups:

1. Document state
- selected file reference
- computed SHA-256 hash

2. Wallet state
- connected wallet address
- current chain ID and network label
- network validity flag (correct/incorrect)

3. Transaction/query state
- notarization loading flag
- verification loading flag
- last transaction hash
- last verified timestamp

4. UX feedback state
- status messages
- error messages
- copy-to-clipboard feedback

5. Local persistence state
- recent verification history array (localStorage-backed)

Why this matters:
- Prevents conflicting UI messages
- Avoids invalid action sequences
- Improves reliability under async wallet and RPC operations

## 17. Edge Cases Handled

Bit-Verify currently handles these operational edge cases:

1. Wallet extension missing
- Shows explicit MetaMask missing error

2. Wrong chain selected
- Network badge turns red
- App attempts network switch/add during wallet flow

3. Empty file hash usage
- Notarize/verify blocked until valid hash exists

4. Duplicate notarization attempt
- Contract revert surfaced in UI as error

5. Clipboard blocked by browser policy
- Copy action failure is caught and displayed

6. Corrupted local history payload
- Invalid JSON in localStorage is safely cleared

## 18. Smart Contract Invariants

The contract behavior is designed around core invariants:

1. A zero hash (`bytes32(0)`) is invalid and never accepted.
2. A hash can be notarized only once.
3. Stored timestamp equals chain block timestamp at notarization time.
4. Verification is read-only and never mutates state.

These invariants simplify auditability and reduce unintended state transitions.

## 19. Security Assumptions and Boundaries

Security assumptions:

1. User wallet keys are securely managed by MetaMask.
2. Rootstock testnet consensus provides ledger integrity.
3. Browser runtime is trusted on user machine for local hash computation.

Security boundaries:

1. App does not protect against compromised user devices.
2. App does not encrypt local files; users must handle sensitive data policy.
3. Frontend is public code; contract address/ABI are intentionally public.

Operational recommendation:
- Never expose seed phrase/private keys.
- Verify chain and contract address before signing.

## 20. Performance Characteristics

1. Hash generation complexity scales with file size.
2. Network calls are minimal: one write tx for notarize, one read call for verify.
3. localStorage history is lightweight (small capped list).
4. No backend round trips for hashing, reducing latency and infra dependence.

For very large files, hashing delay is expected and represented with loading state.

## 21. Data Objects (Conceptual)

### Verification history record

Each local history item conceptually contains:

1. `hash` (hex string)
2. `found` (boolean)
3. `blockchainTimestamp` (number, zero when not found)
4. `checkedAt` (ISO date-time string)
5. `chainId` (hex string)

This model provides compact local auditability of user verification activity.

## 22. Testing Matrix (Recommended)

Functional tests:

1. Upload same file twice -> identical hash expected
2. Upload different file -> different hash expected
3. Notarize then verify same file -> non-zero timestamp expected
4. Verify non-notarized file -> zero/not-found expected

Wallet/network tests:

1. No MetaMask -> graceful wallet error expected
2. Wrong chain -> red badge and switch prompt expected
3. Insufficient tRBTC -> tx failure surfaced to user expected

UX tests:

1. Copy hash/tx -> clipboard write success expected
2. Clear history -> local list reset expected
3. Reload page -> history persistence expected

## 23. Known Limitations (Current Version)

1. No backend identity/account system.
2. No multi-user server-side audit log (history is local only).
3. No multi-chain support in current UI.
4. Not optimized for huge-file streaming hash strategies yet.
5. No automated end-to-end test harness included currently.

These are acceptable for MVP/hackathon scope and can be expanded later.

## 24. SDG 16 Mapping (Detailed)

Bit-Verify contributes to SDG 16 by supporting transparency and trust in digital records.

Mechanism mapping:

1. Immutable timestamping reduces dispute over document chronology.
2. Public verifiability increases accountability.
3. Tamper-evident hashing supports institutional integrity.
4. Low-cost verification can help resource-constrained organizations.

## 25. Reviewer-Focused Summary

For judges, evaluators, or stakeholders:

1. Technical novelty: practical blockchain notarization with Bitcoin-secured ecosystem alignment.
2. Practicality: no backend dependency for core proof workflow.
3. Privacy-preserving: only hash is anchored, not full content.
4. Reliability: network guardrails, loading/error states, and deterministic verification.
5. Extensibility: architecture supports future certificates, dashboards, and enterprise workflows.
