# CalledIt

**Seal it now. Prove it later.**

CalledIt is a Web3 prediction time capsule on Base Sepolia. A prediction is committed on-chain as a hash, then revealed after a chosen date. The contract verifies that the revealed text matches the original commitment. It proves timing and integrity, not whether a prediction is true.

Built as a 42Blockchain common-core capstone with Solidity, Foundry, React, TypeScript, Vite, and viem.

## Deployment

| | |
| --- | --- |
| Network | Base Sepolia |
| Chain ID | `84532` |
| Contract | [`0x4bB9e85126eE5b7e16Da6A1Cd626C6EBcE789F5f`](https://sepolia.basescan.org/address/0x4bB9e85126eE5b7e16Da6A1Cd626C6EBcE789F5f) |
| Deployment block | `63907858` |
| Solidity | `0.8.24` |

## How it works

1. Connect a browser wallet on Base Sepolia.
2. Write a prediction of up to 280 Unicode code points and choose a future reveal time.
3. Download a private JSON backup containing the prediction and a randomly generated 32-byte secret.
4. Seal the commitment on-chain. The contract records its author and reveal time and emits `PredictionSealed`.
5. After the deadline, import the backup and reveal from the same wallet. The contract checks the commitment, marks the prediction revealed, and emits `PredictionRevealed` with the text.

The frontend displays the latest 20 predictions. Revealed text is reconstructed from contract events. All users interact with the same deployed contract.

The commitment binds the prediction and secret to the network, contract, and author:

```solidity
keccak256(abi.encode(block.chainid, address(this), author, prediction, secret))
```

## Run locally

Requirements: Node.js **22.18+**, npm, Foundry, and a browser wallet extension such as MetaMask or Rabby. Transactions require Base Sepolia test ETH. In WSL, use the Linux versions of Node.js, npm, and Foundry.

From the repository root:

```bash
cd contracts
forge build
cd ../frontend
npm ci
npm run sync-abi
cp .env.example .env.local
npm run dev
```

Open the URL printed by Vite, normally `http://127.0.0.1:5173`, in the browser containing the wallet extension.

The example configuration already contains the public deployment address, deployment block, and Base Sepolia RPC endpoint. No API key or WalletConnect project ID is required. Restart Vite after changing environment settings.

## Tests and production build

From the repository root:

```bash
cd contracts
forge test -vv
cd ../frontend
npm test
npm run build
```

Contract tests cover stored records, emitted events, reveal deadlines, author permissions, invalid commitments, incorrect secrets, duplicate reveals, and randomized seal/reveal cases. Frontend tests cover backup validation, hashing, wallet permissions, account changes, and network checks.

For the local blockchain integration test, start `anvil` in a separate terminal. Then, from `frontend`:

```bash
npm run test:integration
```

The integration test uses Anvil's public development account on localhost chain `31337`. It deploys the contract, checks JavaScript/Solidity hash compatibility, seals a prediction, rejects an early reveal, advances time, and verifies a successful reveal and its event.

The production frontend is generated in `frontend/dist` and can be served by a static web host.

## Repository structure

```text
contracts/
  src/CalledIt.sol           Smart contract
  test/CalledIt.t.sol        Contract tests
  foundry.toml              Solidity compiler configuration
frontend/
  src/App.tsx               Prediction form, reveal flow, and feed
  src/wallet.ts             Browser wallet connection and signing guards
  src/useBrowserWallet.ts   Account and network state
  src/prediction.ts         Commitment hashing and backup validation
  src/abi.ts                Generated contract ABI
  scripts/sync-abi.mjs      ABI synchronization from Foundry artifacts
  scripts/integration.mjs   Local blockchain integration test
  .env.example              Public deployment configuration
SCOPE.md                    Project scope
```

The only runtime dependencies are React, React DOM, and viem. The frontend connects directly to the browser wallet; it does not use a wallet SDK bundle or a backend service.

## Privacy and limitations

- Backups contain the prediction and secret in plaintext. Keep them private until reveal and out of version control. Losing the backup prevents revelation.
- The contract stores the commitment, author, reveal time, and reveal status. Prediction text is published in an event at reveal; the text and secret also become public in transaction calldata.
- The contract accepts 1–1120 UTF-8 bytes on reveal. The frontend additionally limits input to 280 Unicode code points. A commitment created outside the frontend can contain text that will fail the reveal length check.
- Reveal eligibility uses the blockchain timestamp. The browser clock is only a display aid.
- The public RPC may rate-limit requests. Event queries use 2,000-block ranges starting at the deployment block; this approach is intended for a small capstone deployment.
- Disconnecting clears the application's wallet state; it does not revoke extension permissions. QR-based wallet connections are not supported.
- This is an educational testnet project without an external truth oracle, betting, prizes, administrator, or recovery mechanism. It has not undergone a security audit.
