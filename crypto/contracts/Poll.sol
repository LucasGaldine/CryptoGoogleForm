// SPDX-License-Identifier: GPL-3.0
pragma solidity >=0.8.0 <0.9.0;

import "./Verifier.sol";

contract Poll is Groth16Verifier {
    uint256 public merkleRoot;
    uint256 public formId;

    mapping(uint256 => bool) public nullifierUsed;
    uint256 public trueCount;
    uint256 public falseCount;

    function getTally() external view returns (uint256, uint256, uint256) {
        return (trueCount, falseCount, trueCount + falseCount);
    }

    function informForm(uint256 root, uint256 id) external {
        merkleRoot = root;
        formId = id;
    }

    function submission(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[4] calldata publicSignals
    ) external {
        uint256 nullifier = publicSignals[0];

        require(publicSignals[1] == merkleRoot, "Wrong form root");
        require(publicSignals[2] == formId, "Wrong form ID");
        require(publicSignals[3] <= 1, "Vote must be 0 or 1");
        require(!nullifierUsed[nullifier], "Nullifier already used");
        require(
            this.verifyProof(_pA, _pB, _pC, publicSignals),
            "Invalid proof"
        );

        nullifierUsed[nullifier] = true;
        if (publicSignals[3] == 1) {
            trueCount += 1;
        } else {
            falseCount += 1;
        }
    }
}
