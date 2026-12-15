# Architecture

## Browser demo

- [`index.html`](../index.html) and [`styles.css`](../styles.css) define the demo screens and their styles.
- [`public/scripts/script.js`](../public/scripts/script.js) handles the form, keeps the demo key in page memory, and displays proof progress and results.
- [`public/scripts/crypto.js`](../public/scripts/crypto.js) contains the cryptography and blockchain helpers: Merkle path construction, proof generation, proof formatting, contract connections, submissions, and `getTally()`. The private key and Merkle path stay on the device. These helpers return data or throw errors; they do not access the DOM or update UI state. `getTally()` returns `{ trueCount, falseCount, total }` as ordinary JavaScript numbers and rejects counts outside the safe integer range. The demo uses `getBottomIndex(merkleTree, privateKey)` to calculate `Number(privateKey) - 1`, since keys 1–32 were registered in that order. This is a demo convention; the circuit still checks that the key actually matches the selected leaf. The main entry point is `submitVote(privateKey, answerOption)`: it loads the registration tree, builds the membership path and circuit inputs, calls `generateZKProof()` and `submitToBlockchain()`, then returns `{ proof, publicSignals, transactionHash }`. It returns no private inputs. The UI calls only this entry point for submission.
- [`public/scripts/merkle_tree.mjs`](../public/scripts/merkle_tree.mjs) is a local copy of HW3's reusable Merkle tree helpers, adapted to depth 5 (32 voters). `crypto.js` contains the adapted `getMerkleProof()` helper. The JSON stores every tree level, including the final `[formRoot]` level, matching HW3; no reformatting is needed. The browser uses its siblings and directions as circuit inputs. The original HW3 files are unchanged.
- [`circuits/zk.circom`](../circuits/zk.circom) defines the roster membership, nullifier, and answer constraints. Browser proving uses `build/zk_js/zk.wasm` and `build/zk_final.zkey`.

`npm start` starts Anvil on `http://127.0.0.1:8545`, waits for its RPC endpoint, deploys and configures the poll, then starts the local Node server on `http://127.0.0.1:8765/`. The server serves the page, scripts, and proving files. Install Foundry with `foundryup` before starting. The launcher also checks Foundry's default `~/.foundry/bin` directory. Press Ctrl+C to stop the demo; if startup or either service fails, the other processes are stopped too. Anvil starts with a fresh in-memory chain and a fresh poll each time.

Automatic deployment compiles `Poll.sol` with Forge, deploys it using Anvil's first unlocked account, calls `informForm` with the demo roster root and form ID, and writes `public/poll-config.json` with the address, network ID, and RPC URL. The generated configuration is ignored by Git. Compilation uses a temporary directory so it does not overwrite the circuit artifacts in `build/`. `npm run deploy` remains available to create a fresh poll manually on an already running Anvil instance; it is not needed for normal startup.

The browser loads ethers and snarkJS from locally served browser builds. After generating a proof, it loads the poll configuration, checks the network and deployed code, formats the proof with `groth16.exportSolidityCallData`, and sends `Poll.submission` directly to Anvil using its first unlocked development account. No browser wallet is required for this local demo. This account pays the transaction fee and is separate from the private demo membership key. After the transaction is confirmed, the confirmation screen displays its receipt and a View results link to `results.html`. That separate page calls `Poll.getTally()` through the RPC provider to display True/False percentages, progress bars, and vote counts. Reads require no signer or transaction, and the page can be opened directly without signing in. The Refresh button reads the latest counts again. Cryptography and blockchain logic is shared in `public/scripts/crypto.js`. The UI script `public/scripts/results.js` calls `getTally()`, calculates display percentages, renders results, and manages loading and error messages. Read failures can be retried without resubmitting the vote. Duplicate submissions display an error from the contract.

Use `npm run start:web` to run just the web server, for example when Anvil is already running in another terminal.

## Local backend

The browser no longer calls the legacy `POST /api/submissions` endpoint below; voting goes directly to Anvil. The endpoint remains available for the earlier server-verification demo, with a separate in-memory tally.

[`server/verify.js`](../server/verify.js) exports `verifySubmission(submission, expected)`. The submission contains `{ proof, publicSignals }`, as returned by the browser's proof generator. The verifier reads `[nullifier, formRoot, formId, answerOption]` from `publicSignals`. The server supplies the expected `formRoot` and `formId` as decimal strings and loads its verification key from `server/verification_key.json`. The verifier returns `{ nullifier, formId, answerOption }` for a valid submission or `null` when it rejects one.

[`server/server.js`](../server/server.js) handles `POST /api/submissions`. It accepts the browser's proof payload, verifies it against the fixed roster and form ID, and records an unused nullifier together with the vote. It returns the True, False, and total counts for the confirmation screen. A repeat nullifier returns HTTP `409` and leaves the tally unchanged.

The server keeps the tally and used nullifiers in memory, so restarting it resets the poll. It serves only the public files required by the browser demo.

## On-chain verifier

[`contracts/Verifier.sol`](../contracts/Verifier.sol) is generated from `build/zk_final.zkey` with snarkJS. Its `Groth16Verifier.verifyProof` function verifies the circuit's four public signals in this order: `[nullifier, formRoot, formId, answerOption]`.

[`contracts/Poll.sol`](../contracts/Poll.sol) inherits that verifier. `informForm` sets the expected form root and form ID; `submission` accepts the four public signals, checks the root, form ID, and binary answer, rejects a previously used nullifier, and verifies the proof. The proof coordinates should be passed in the ordering expected by `Groth16Verifier.verifyProof`.

After a valid submission, the contract marks the nullifier used and increments `trueCount` or `falseCount`. Rejected submissions leave the counts unchanged. `getTally()` returns both counters and their sum in one read. These counts belong to the deployed poll and reset with the local chain or a fresh deployment. As before, `informForm` is unrestricted in this local demo.

The circuit uses `formId` to scope the nullifier to a form. It still accepts one answer; supporting multiple questions requires a separate circuit change. Renaming the former `questionId` input did not change the constraints or public-signal ordering, so the existing proving key and verifier remain compatible with the rebuilt browser prover.

For production, registration would give each voter their leaf index and Merkle membership path, allowing random private keys without searching or downloading the whole tree. The path must match the root accepted by the contract and may need refreshing if registrations change. This demo keeps the public tree and simple sequential keys to make testing easier.

`connectToPoll()` returns `{ poll, provider }` after checking the configured network and deployed code. `submitToBlockchain()` and `getTally()` call the contract directly and each close their provider in a `finally` block. Failed connection setup closes the provider before throwing an error.
