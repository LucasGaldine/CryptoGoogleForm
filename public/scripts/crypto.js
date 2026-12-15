const merkleDepth = 5;
const voterCount = 2 ** merkleDepth;

// Submit user vote
async function submitVote(privateKey, answerOption) {
  // Fetch the registration merkle tree
  const response = await fetch("/public/demo-roster.json");
  if (!response.ok) {
    throw new Error("Could not load the demo Merkle tree.");
  }

  const merkleTree = await response.json();

  // Get the merkle proof
  const leafIndex = getLeafIndex(merkleTree, privateKey);
  if (leafIndex === -1) {
    throw new Error("This private key is not registered for the form.");
  }

  const merkleProof = getMerkleProof(merkleTree.levels, leafIndex);

  // Generate the zk proof
  const circuit_input = {
    privateKey,
    merkleSiblings: merkleProof.siblings,
    directions: merkleProof.directions,
    formRoot: merkleTree.formRoot,
    formId: merkleTree.formId,
    answerOption,
  };

  const zk_proof = await generateZKProof(circuit_input);

  // Submit the vote to the blockchain
  const transactionHash = await submitToBlockchain(zk_proof);

  return { ...zk_proof, transactionHash };
}

// Finds the users location in merkle tree
/*
NOTE: A production application would want to supply a proof of registration
for each form the user is a part of.
*/
function getLeafIndex(merkleTree, privateKey) {
  const leafIndex = Number(privateKey) - 1;
  if (
    !Number.isInteger(leafIndex) ||
    leafIndex < 0 ||
    leafIndex >= merkleTree.levels[0].length
  ) {
    return -1;
  }
  return leafIndex;
}

// Calculate the users merkle proof
function getMerkleProof(levels, leafIndex) {
  if (
    !Number.isInteger(leafIndex) ||
    leafIndex < 0 ||
    leafIndex >= voterCount
  ) {
    throw new RangeError("Voter index is outside the Merkle tree");
  }

  const siblings = [];
  const directions = [];
  const path = [];
  let index = leafIndex;

  for (let level = 0; level < merkleDepth; level++) {
    const direction = index % 2;
    let siblingIndex = index + 1;
    if (direction === 1) {
      siblingIndex = index - 1;
    }

    siblings.push(levels[level][siblingIndex]);
    directions.push(direction);
    path.push(levels[level][index]);
    index = Math.floor(index / 2);
  }

  const merkleRoot = levels[merkleDepth][0];
  path.push(merkleRoot);
  return { merkleRoot, siblings, directions, path };
}

// Generate the proof
async function generateZKProof(circuitInputs) {
  return globalThis.snarkjs.groth16.fullProve(
    circuitInputs,
    "./build/zk_js/zk.wasm",
    "./build/zk_final.zkey",
  );
}

//Submit the proof to the block chain
async function submitToBlockchain({ proof, publicSignals }) {
  const { poll, provider } = await connectToPoll();
  try {
    const signer = await provider.getSigner(0);
    const calldata = await globalThis.snarkjs.groth16.exportSolidityCallData(
      proof,
      publicSignals,
    );
    const [a, b, c, signals] = JSON.parse(`[${calldata}]`);
    const transaction = await poll.connect(signer).submission(a, b, c, signals);
    await transaction.wait();
    return transaction.hash;
  } catch (error) {
    const detail =
      error.reason ||
      error.info?.error?.message ||
      error.shortMessage ||
      error.message;
    if (detail?.includes("Nullifier already used")) {
      throw new Error("You have already voted on this form.");
    }
    throw new Error(detail || "Could not submit the vote to the local poll.");
  } finally {
    provider.destroy();
  }
}

// Connect to the deployed poll and return its contract and provider.
async function connectToPoll() {
  const response = await fetch("/public/poll-config.json", {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(
      "Deploy the poll first: run npm run deploy while Anvil is running.",
    );
  }
  const config = await response.json();
  const provider = new globalThis.ethers.JsonRpcProvider(config.rpcUrl);

  try {
    const network = await provider.getNetwork();
    if (network.chainId.toString() !== config.chainId) {
      throw new Error("Wrong blockchain network. Run npm run deploy again.");
    }
    if ((await provider.getCode(config.address)) === "0x") {
      throw new Error(
        "Poll not found. Run npm run deploy after restarting Anvil.",
      );
    }

    // Reads need only the provider; submissions connect an unlocked Anvil signer.
    const poll = new globalThis.ethers.Contract(
      config.address,
      [
        "function submission(uint256[2], uint256[2][2], uint256[2], uint256[4])",
        "function getTally() view returns (uint256 trueCount, uint256 falseCount, uint256 total)",
      ],
      provider,
    );
    return { poll, provider };
  } catch (error) {
    // Failed connections have no caller to clean them up.
    provider.destroy();
    throw new Error(
      error.shortMessage ||
        error.message ||
        "Could not connect to the local poll.",
    );
  }
}

// Read contract data and return plain numbers, with no UI updates.
async function getTally() {
  const { poll, provider } = await connectToPoll();
  try {
    const tally = await poll.getTally();
    return {
      trueCount: toSafeCount(tally.trueCount),
      falseCount: toSafeCount(tally.falseCount),
      total: toSafeCount(tally.total),
    };
  } finally {
    provider.destroy();
  }
}

// Avoid silently losing precision when converting Solidity uint256 values.
function toSafeCount(value) {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("The vote count exceeds JavaScript's safe integer range.");
  }
  return Number(value);
}
