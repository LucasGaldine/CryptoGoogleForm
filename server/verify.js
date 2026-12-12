const snarkjs = require("snarkjs");
const verificationKey = require("./verification_key.json");

// Verify a submission against the form and question selected by the server
async function verifySubmission(submission, expected) {
  if (submission === null || submission === undefined) {
    return null;
  }

  // Check if proof format is valid
  const proof = submission.proof;
  const publicSignals = submission.publicSignals;
  if (
    !proof ||
    proof.protocol !== "groth16" ||
    proof.curve !== verificationKey.curve
  ) {
    return null;
  }

  // Check if public inputs are valid
  if (!Array.isArray(publicSignals) || publicSignals.length !== 4) {
    return null;
  }

  const [nullifier, formRoot, questionId, answerOption] = publicSignals;

  // Require a single decimal representation for the stored nullifier
  if (typeof nullifier !== "string" || !/^(0|[1-9]\d{0,76})$/.test(nullifier)) {
    return null;
  }

  // Check if the form and question are valid
  if (formRoot !== expected.formRoot || questionId !== expected.questionId) {
    return null;
  }

  // Check if the votes is true or false
  if (answerOption !== "0" && answerOption !== "1") {
    return null;
  }

  // Verify the proof with the server's verification key
  try {
    const valid = await snarkjs.groth16.verify(
      verificationKey,
      publicSignals,
      proof,
    );
    if (!valid) {
      return null;
    }
  } catch {
    return null;
  }

  return { nullifier, questionId, answerOption };
}

module.exports = { verifySubmission };
