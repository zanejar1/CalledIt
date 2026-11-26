// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title CalledIt
/// @notice Seal predictions now and reveal their contents later.
contract CalledIt {
    struct Prediction {
        address author;
        bytes32 commitment;
        uint64 revealAt;
        bool revealed;
    }

    // IDs begin at 1; an unused ID has an author of address(0).
    uint256 public nextPredictionId = 1;
    mapping(uint256 => Prediction) public predictions;

    error InvalidCommitment();
    error InvalidRevealTime();
    error PredictionNotFound();
    error NotAuthor();
    error TooEarly();
    error AlreadyRevealed();
    error InvalidPrediction();
    error CommitmentMismatch();

    event PredictionSealed(uint256 indexed id, address indexed author, bytes32 commitment, uint64 revealAt);
    event PredictionRevealed(uint256 indexed id, address indexed author, string prediction);

    function seal(bytes32 commitment, uint64 revealAt) external returns (uint256 id) {
        if (commitment == bytes32(0)) revert InvalidCommitment();
        if (revealAt <= block.timestamp) revert InvalidRevealTime();
        id = nextPredictionId++;
        predictions[id] = Prediction(msg.sender, commitment, revealAt, false);
        emit PredictionSealed(id, msg.sender, commitment, revealAt);
    }

    /// @dev ABI encoding and domain separation must match the frontend exactly.
    function commitmentFor(address author, string calldata prediction, bytes32 secret)
        public view returns (bytes32)
    {
        return keccak256(abi.encode(block.chainid, address(this), author, prediction, secret));
    }

    function reveal(uint256 id, string calldata prediction, bytes32 secret) external {
        Prediction storage record = predictions[id];
        if (record.author == address(0)) revert PredictionNotFound();
        if (record.author != msg.sender) revert NotAuthor();
        if (record.revealed) revert AlreadyRevealed();
        if (block.timestamp < record.revealAt) revert TooEarly();
        if (bytes(prediction).length == 0 || bytes(prediction).length > 1120) revert InvalidPrediction();
        if (commitmentFor(msg.sender, prediction, secret) != record.commitment) revert CommitmentMismatch();
        record.revealed = true;
        emit PredictionRevealed(id, msg.sender, prediction);
    }
}
