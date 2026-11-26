WHAT  : CalledIt — seal private predictions on Base Sepolia and reveal them after a chosen date; no betting or truth judging.
STATE : Prediction ID -> author, commitment hash, reveal time, revealed flag.
FNS   : seal(bytes32 commitment, uint64 revealAt), reveal(uint256 id, string prediction, bytes32 secret).
EVENTS: PredictionSealed(id, author, commitment, revealAt), PredictionRevealed(id, author, prediction).
