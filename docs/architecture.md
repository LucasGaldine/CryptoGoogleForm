# Architecture

## Browser demo

- [`frontend/index.html`](../frontend/index.html) and [`frontend/styles.css`](../frontend/styles.css) define the demo screens and their styles.
- [`frontend/scripts/script.js`](../frontend/scripts/script.js) handles the form, keeps the demo key in page memory, and displays proof progress and results.
- [`frontend/scripts/crypto.js`](../frontend/scripts/crypto.js) contains the cryptography and blockchain helpers: Merkle path construction, proof generation, proof formatting, contract connections, submissions, and `getTally()`. The private key and Merkle path stay on the device. These helpers return data or throw errors; they do not access the DOM or update UI state. `getTally()` returns `{ trueCount, falseCount, total }` as ordinary JavaScript numbers and rejects counts outside the safe integer range. The demo uses `getLeafIndex(merkleTree, privateKey)` to calculate `Number(privateKey) - 1`, since keys 1–32 were registered in that order. This is a demo convention; the circuit still checks that the key actually matches the selected leaf. The main entry point is `submitVote(privateKey, answerOption)`: it loads the registration tree, builds the membership path and circuit inputs, calls `generateZKProof()` and `submitToBlockchain()`, then returns `{ proof, publicSignals, transactionHash }`. It returns no private inputs. The UI calls only this entry point for submission.
- [`frontend/scripts/merkle_tree.mjs`](../frontend/scripts/merkle_tree.mjs) is a local copy of HW3's reusable Merkle tree helpers, adapted to depth 5 (32 voters). `crypto.js` contains the adapted `getMerkleProof()` helper. The JSON stores every tree level, including the final `[formRoot]` level, matching HW3; no reformatting is needed. The browser uses its siblings and directions as circuit inputs. The original HW3 files are unchanged.
- [`crypto/circuits/zk.circom`](../crypto/circuits/zk.circom) defines the roster membership, nullifier, and answer constraints. Browser proving uses `crypto/artifacts/zk_js/zk.wasm` and `crypto/artifacts/zk_final.zkey`.

`npm start` starts Anvil on `http://127.0.0.1:8545`, waits for its RPC endpoint, deploys and configures the poll, builds `dist/`, then starts the local Node server on `http://127.0.0.1:8765/`. The server serves only the generated `dist/` directory. Install Foundry with `foundryup` before starting. The launcher also checks Foundry's default `~/.foundry/bin` directory. Press Ctrl+C to stop the demo; if startup or either service fails, the other processes are stopped too. Anvil starts with a fresh in-memory chain and a fresh poll each time.

Automatic deployment compiles `Poll.sol` with Forge, deploys it using Anvil's first unlocked account, calls `informForm` with the demo roster root and form ID, and writes `dist/config.json` with the address, network ID, and RPC URL. The generated configuration is ignored by Git. Compilation uses a temporary directory so it does not overwrite the circuit artifacts in `crypto/artifacts/`. `npm run deploy` remains available to create a fresh poll manually on an already running Anvil instance; it is not needed for normal startup.

The browser loads ethers and snarkJS from locally served browser builds. After generating a proof, it loads the poll configuration, checks the network and deployed code, formats the proof with `groth16.exportSolidityCallData`, and sends `Poll.submission` directly to Anvil using its first unlocked development account. No browser wallet is required for this local demo. This account pays the transaction fee and is separate from the private demo membership key. After the transaction is confirmed, the confirmation screen displays its receipt and a View results link to `results.html`. That separate page calls `Poll.getTally()` through the RPC provider to display True/False percentages, progress bars, and vote counts. Reads require no signer or transaction, and the page can be opened directly without signing in. The Refresh button reads the latest counts again. Cryptography and blockchain logic is shared in `frontend/scripts/crypto.js`. The UI script `frontend/scripts/results.js` calls `getTally()`, calculates display percentages, renders results, and manages loading and error messages. Read failures can be retried without resubmitting the vote. Duplicate submissions display an error from the contract.

Use `npm run start:web` to run just the web server, for example when Anvil is already running in another terminal.

## Local backend

[`server/start.js`](../server/start.js) coordinates startup and shutdown. [`server/blockchain.js`](../server/blockchain.js) contains `startBlockchain()` to launch Anvil and `waitForBlockchain()` to wait for its RPC endpoint. `start.js` then runs deployment, builds the website, and starts the web server. Ctrl+C cancels any pending readiness check and stops the child processes.

[`server/server.js`](../server/server.js) serves files from `dist/`, choosing content types by extension and rejecting paths outside that directory. It does not accept vote submissions, verify proofs, track nullifiers, or maintain a tally. The browser sends votes directly to Anvil; `Poll.sol` and its inherited verifier enforce proof validity and count accepted votes.

## On-chain verifier

[`crypto/contracts/Verifier.sol`](../crypto/contracts/Verifier.sol) is generated from `crypto/artifacts/zk_final.zkey` with snarkJS. Its `Groth16Verifier.verifyProof` function verifies the circuit's four public signals in this order: `[nullifier, formRoot, formId, answerOption]`.

[`crypto/contracts/Poll.sol`](../crypto/contracts/Poll.sol) inherits that verifier. `informForm` sets the expected form root and form ID; `submission` accepts the four public signals, checks the root, form ID, and binary answer, rejects a previously used nullifier, and verifies the proof. The proof coordinates should be passed in the ordering expected by `Groth16Verifier.verifyProof`.

After a valid submission, the contract marks the nullifier used and increments `trueCount` or `falseCount`. Rejected submissions leave the counts unchanged. `getTally()` returns both counters and their sum in one read. These counts belong to the deployed poll and reset with the local chain or a fresh deployment. As before, `informForm` is unrestricted in this local demo.

The circuit uses `formId` to scope the nullifier to a form. It still accepts one answer; supporting multiple questions requires a separate circuit change. Renaming the former `questionId` input did not change the constraints or public-signal ordering, so the existing proving key and verifier remain compatible with the rebuilt browser prover.

For production, registration would give each voter their leaf index and Merkle membership path, allowing random private keys without searching or downloading the whole tree. The path must match the root accepted by the contract and may need refreshing if registrations change. This demo keeps the public tree and simple sequential keys to make testing easier.

`connectToBlockchain()` returns `{ formContract, blockchainConnection }` after checking the configured network and deployed code. `submitToBlockchain()` and `getTally()` call the contract directly and each close their provider in a `finally` block. Failed connection setup closes the provider before throwing an error.

The public registration tree source is `frontend/form-merkle-tree.json`; the build publishes it at `/form-merkle-tree.json`. It is used by both proof preparation and contract deployment.

## Website build

`npm run build` recreates `dist/` from the website sources and selected browser artifacts. The HTML loads scripts from `/scripts/` and prebuilt ethers/snarkJS browser bundles from `/libraries/`. The prover loads `/proving/zk.wasm` and `/proving/zk_final.zkey`. The generated deployment configuration is published at `/config.json` when available.

Website sources live in `frontend/`; dependencies and circuit artifacts remain in `node_modules/` and `crypto/artifacts/`. Server code, circuit sources, the rest of the dependencies, `.r1cs`, `.sym`, and witness scripts are not copied. No symlinks are used. `dist/` is generated and ignored by Git; edit the sources and rebuild rather than editing it directly. The existing library bundles are already browser-ready, so the website build copies them without adding another bundler.

`npm start` deploys, builds, and serves automatically. `npm run start:web` builds and serves against an existing deployment. After editing source files while the server is running, run `npm run build` and reload the browser. `npm run deploy` updates `dist/config.json` so a manual redeployment immediately changes the served contract address.

## Cryptography source and artifacts

`crypto/circuits/` contains the Circom source; `crypto/artifacts/` contains the compiled circuit files and proving key. The Solidity contracts live in `crypto/contracts/`. The compiler's own repository was moved outside this project to `../circom-compiler/`; compilation uses the installed `circom` command.

To rebuild the circuit after a source change, run this from the project root:

```sh
circom crypto/circuits/zk.circom --r1cs --wasm --sym -l node_modules -o crypto/artifacts
```

A change to circuit constraints also requires updating the proving key and generated verifier. `npm run build` copies the current WASM and proving key into `dist/proving/`; it does not compile circuits or generate proving keys.

Shared Anvil settings (host, port, chain ID, and derived RPC URL) live in `server/config.js`. Both blockchain startup and deployment import those settings. Deployment writes only the public RPC URL, chain ID, and contract address into `dist/config.json` for the browser. Website rebuilds preserve that generated file, and no deployment configuration is kept in `frontend/`.
