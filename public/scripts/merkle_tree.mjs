export const merkleDepth = 5;
export const voterCount = 2 ** merkleDepth;

export function buildMerkleTree(publicKeys, hash) {
  if (
    publicKeys.length !== voterCount ||
    new Set(publicKeys).size !== voterCount
  ) {
    throw new Error(`Expected ${voterCount} distinct public keys`);
  }

  // The circuit treats each registered public key as an already-hashed leaf.
  const levels = [publicKeys.slice()];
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
