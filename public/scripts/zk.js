// Load the public demo roster and build the Merkle path locally.
async function generateDemoSubmissionProof(priv, answerOption) {
  const response = await fetch("/public/demo-roster.json");
  if (!response.ok) {
    throw new Error("Could not load the demo roster.");
  }
  const roster = await response.json();
  const merkleSiblings = [];
  const merklePathBits = [];

  // Demo key 1 is at leaf 0. Each level pairs neighboring nodes.
  let index = Number(priv) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= roster.levels[0].length) {
    throw new Error("The demo key has no roster entry.");
  }
  for (const level of roster.levels) {
    const pathBit = index % 2;
    merklePathBits.push(pathBit);
    merkleSiblings.push(level[index + 1 - 2 * pathBit]);
    index = Math.floor(index / 2);
  }

  return generateSubmissionProof({
    priv,
    merkleSiblings,
    merklePathBits,
    formRoot: roster.formRoot,
    questionId: roster.questionId,
    answerOption,
  });
}

// Generate the proof
async function generateSubmissionProof(circuitInputs) {
  return globalThis.snarkjs.groth16.fullProve(
    circuitInputs,
    "./build/zk_js/zk.wasm",
    "./build/zk_final.zkey",
  );
}
