# Architecture

## Browser demo

- [`index.html`](../index.html) and [`styles.css`](../styles.css) define the demo screens and their styles.
- [`public/scripts/script.js`](../public/scripts/script.js) handles the form, keeps the demo key in page memory, and displays proof progress and results.
- [`public/scripts/zk.js`](../public/scripts/zk.js) assembles the circuit inputs and generates the Groth16 proof in the browser. The private key and Merkle path stay on the device.
- [`circuits/zk.circom`](../circuits/zk.circom) defines the roster membership, nullifier, and answer constraints. Browser proving uses `build/zk_js/zk.wasm` and `build/zk_final.zkey`.

`npm start` starts the local Node server on `http://127.0.0.1:8765/` and serves the page, scripts, and proving files.

## Local backend

[`server/verify.js`](../server/verify.js) exports `verifySubmission(submission, expected)`. The submission contains `{ proof, publicSignals }`, as returned by the browser's proof generator. The verifier reads `[nullifier, formRoot, questionId, answerOption]` from `publicSignals`. The server supplies the expected `formRoot` and `questionId` as decimal strings and loads its verification key from `server/verification_key.json`. The verifier returns `{ nullifier, questionId, answerOption }` for a valid submission or `null` when it rejects one.

[`server/server.js`](../server/server.js) handles `POST /api/submissions`. It accepts the browser's proof payload, verifies it against the fixed roster and question, and records an unused nullifier together with the vote. It returns the True, False, and total counts for the confirmation screen. A repeat nullifier returns HTTP `409` and leaves the tally unchanged.

The server keeps the tally and used nullifiers in memory, so restarting it resets the poll. It serves only the public files required by the browser demo.

## On-chain verifier

[`contracts/Verifier.sol`](../contracts/Verifier.sol) is generated from `build/zk_final.zkey` with snarkJS. Its `Groth16Verifier.verifyProof` function verifies the circuit's four public signals in this order: `[nullifier, formRoot, questionId, answerOption]`.

[`contracts/Poll.sol`](../contracts/Poll.sol) inherits that verifier. `informForm` sets the expected form root and question ID; `submission` accepts the four public signals, checks the root, question, and binary answer, rejects a previously used nullifier, and verifies the proof. The proof coordinates should be passed in the ordering expected by `Groth16Verifier.verifyProof`.
