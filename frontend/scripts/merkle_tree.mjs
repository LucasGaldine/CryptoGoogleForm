export const merkleDepth = 5;
export const voterCount = 2 ** merkleDepth;

export function buildMerkleTree(publicKeys, hash) {
  if (
    publicKeys.length < 1 || publicKeys.length > voterCount ||
    new Set(publicKeys).size !== publicKeys.length || publicKeys.includes("0")
  ) {
    throw new Error(`Expected 1 to ${voterCount} distinct nonzero public keys`);
  }

  // The circuit treats each registered public key as an already-hashed leaf.
  const leaves = publicKeys.slice();
  // Fill unused positions so every membership path still has five levels
  while (leaves.length < voterCount) leaves.push("0");
  const levels = [leaves];
  for (let level = 0; level < merkleDepth; level++) {
    const children = levels[level];
    const parents = [];
    for (let i = 0; i < children.length; i += 2) {
      parents.push(hash([children[i], children[i + 1]]));
    }
    levels.push(parents);
  }
  return levels;
}
