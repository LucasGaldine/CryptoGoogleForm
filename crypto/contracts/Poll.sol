// SPDX-License-Identifier: GPL-3.0
pragma solidity >=0.8.0 <0.9.0;

import "./Verifier.sol";

contract Poll is Groth16Verifier {
    uint256 public immutable questionCount;
    uint256 public immutable merkleRoot;
    uint256 public immutable formId;

    mapping(uint256 => bool) public nullifierUsed;
    uint256[] public trueCounts;
    uint256[] public falseCounts;
    uint256 public totalResponses;

    constructor(uint256 root, uint256 id, uint256 count) {
        require(root != 0, "Missing form root");
        require(count >= 1 && count <= 32, "Question count must be 1 to 32");
        questionCount = count;
        trueCounts = new uint256[](count);
        falseCounts = new uint256[](count);
        merkleRoot = root;
        formId = id;
    }

    function getTally()
        external
        view
        returns (uint256[] memory, uint256[] memory, uint256)
    {
        return (trueCounts, falseCounts, totalResponses);
    }

    function submission(
        uint256[2] calldata _pA,
        uint256[2][2] calldata _pB,
        uint256[2] calldata _pC,
        uint256[4] calldata publicSignals
    ) external {
        uint256 nullifier = publicSignals[0];
        require(publicSignals[1] == merkleRoot, "Wrong form root");
        require(publicSignals[2] == formId, "Wrong form ID");
        require(!nullifierUsed[nullifier], "Nullifier already used");

        uint256 encodedAnswers = publicSignals[3];
        require(
            encodedAnswers < 2 ** questionCount,
            "Answers outside form range"
        );
        require(
            this.verifyProof(_pA, _pB, _pC, publicSignals),
            "Invalid proof"
        );

        // Count the submission
        nullifierUsed[nullifier] = true;
        totalResponses += 1;

        for (uint256 i = 0; i < questionCount; i++) {
            uint256 answer = encodedAnswers % 2;

            if (answer == 1) {
                trueCounts[i] += 1;
            } else {
                falseCounts[i] += 1;
            }

            encodedAnswers = encodedAnswers >> 1;
        }
    }
}
