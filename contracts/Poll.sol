// SPDX-License-Identifier: GPL-3.0
pragma solidity >=0.8.0 <0.9.0;

import "./Verifier.sol";

contract Poll is Groth16Verifier {
    uint256 public merkleRoot;
    uint256 public questionID;

    mapping(uint256 => bool) public nullifierUsed;

    function informForm(uint256 root, uint256 qID) external {
        merkleRoot = root;
        questionID = qID;
    }

    function submission(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[4] calldata publicSignals
    ) external {
        uint256 nullifier = publicSignals[0];

        require(publicSignals[1] == merkleRoot, "Wrong form root");
        require(publicSignals[2] == questionID, "Wrong question ID");
        require(publicSignals[3] <= 1, "Vote must be 0 or 1");
        require(!nullifierUsed[nullifier], "Nullifier already used");
        require(
            this.verifyProof(_pA, _pB, _pC, publicSignals),
            "Invalid proof"
        );

        nullifierUsed[nullifier] = true;
    }
}
