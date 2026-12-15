pragma circom 2.0.0;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";

template FormSubmission(depth) {
    signal input privateKey;

    //Merkle proof
    signal input merkleSiblings[depth];
    signal input directions[depth];

    //Expected merkle root
    signal input formRoot;

    signal input formId;
    signal input answerOption;

    signal output nullifier;

    // Verify the merkle proof

    component identityCommitment = Poseidon(1);
    identityCommitment.inputs[0] <== privateKey;

    signal path[depth + 1];
    signal swap[depth];
    component parent[depth];
    path[0] <== identityCommitment.out;

    for (var i = 0; i < depth; i++) {
        directions[i] * (directions[i] - 1) === 0;
        swap[i] <== directions[i] * (merkleSiblings[i] - path[i]);

        parent[i] = Poseidon(2);
        parent[i].inputs[0] <== path[i] + swap[i];
        parent[i].inputs[1] <== merkleSiblings[i] - swap[i];
        path[i + 1] <== parent[i].out;
    }
    path[depth] === formRoot;

    // Compute one nullifier per voter and form
    component nullifierHash = Poseidon(3);
    nullifierHash.inputs[0] <== 1;
    nullifierHash.inputs[1] <== privateKey;
    nullifierHash.inputs[2] <== formId;
    nullifier <== nullifierHash.out;

    // Bind the proof to an unsigned 32-bit option ID. The verifier checks its form choices.
    component answerBits = Num2Bits(32);
    answerBits.in <== answerOption;
}

component main {public [formRoot, formId, answerOption]} = FormSubmission(5);
