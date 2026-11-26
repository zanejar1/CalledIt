// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {CalledIt} from "../src/CalledIt.sol";

interface Vm {
    function warp(uint256) external;
    function prank(address) external;
    function expectRevert(bytes4) external;
    function expectEmit(bool, bool, bool, bool) external;
    function chainId(uint256) external;
}

contract CalledItTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    CalledIt private target;
    bytes32 constant SECRET = keccak256("test secret");
    string constant TEXT = "Someone will bring a robot to the meetup.";
    event PredictionSealed(uint256 indexed id, address indexed author, bytes32 commitment, uint64 revealAt);
    event PredictionRevealed(uint256 indexed id, address indexed author, string prediction);

    function setUp() public {
        vm.warp(1000);
        target = new CalledIt();
    }

    function sealOne() private returns (uint256) {
        return target.seal(target.commitmentFor(address(this), TEXT, SECRET), 1100);
    }

    function testSealStoresRecordAndEmits() public {
        bytes32 hash = target.commitmentFor(address(this), TEXT, SECRET);
        vm.expectEmit(true, true, false, true);
        emit PredictionSealed(1, address(this), hash, 1100);
        require(target.seal(hash, 1100) == 1, "ID");
        (address author, bytes32 stored, uint64 time, bool revealed) = target.predictions(1);
        require(author == address(this) && stored == hash && time == 1100 && !revealed, "record");
        require(target.nextPredictionId() == 2, "counter");
    }

    function testRevealAtDeadlineEmits() public {
        uint256 id = sealOne();
        vm.warp(1100);
        vm.expectEmit(true, true, false, true);
        emit PredictionRevealed(id, address(this), TEXT);
        target.reveal(id, TEXT, SECRET);
        (,,, bool revealed) = target.predictions(id);
        require(revealed, "revealed");
    }

    function testRejectEarlyReveal() public {
        uint256 id = sealOne();
        vm.expectRevert(CalledIt.TooEarly.selector);
        target.reveal(id, TEXT, SECRET);
    }

    function testRejectOtherAuthor() public {
        uint256 id = sealOne();
        vm.warp(1100);
        vm.expectRevert(CalledIt.NotAuthor.selector);
        vm.prank(address(123));
        target.reveal(id, TEXT, SECRET);
    }

    function testRejectWrongTextAndSecret() public {
        uint256 id = sealOne();
        vm.warp(1100);
        vm.expectRevert(CalledIt.CommitmentMismatch.selector);
        target.reveal(id, "Changed my mind", SECRET);
        vm.expectRevert(CalledIt.CommitmentMismatch.selector);
        target.reveal(id, TEXT, bytes32(uint256(9)));
    }

    function testRejectDuplicateReveal() public {
        uint256 id = sealOne();
        vm.warp(1100);
        target.reveal(id, TEXT, SECRET);
        vm.expectRevert(CalledIt.AlreadyRevealed.selector);
        target.reveal(id, TEXT, SECRET);
    }

    function testRejectInvalidSeal() public {
        vm.expectRevert(CalledIt.InvalidCommitment.selector);
        target.seal(bytes32(0), 1100);
        vm.expectRevert(CalledIt.InvalidRevealTime.selector);
        target.seal(SECRET, 1000);
    }

    function testRejectMissingAndEmptyPrediction() public {
        vm.expectRevert(CalledIt.PredictionNotFound.selector);
        target.reveal(99, TEXT, SECRET);
        uint256 id = target.seal(target.commitmentFor(address(this), "", SECRET), 1100);
        vm.warp(1100);
        vm.expectRevert(CalledIt.InvalidPrediction.selector);
        target.reveal(id, "", SECRET);
    }

    function testCommitmentBindsAuthorAndContract() public {
        bytes32 hash = target.commitmentFor(address(this), TEXT, SECRET);
        require(hash != target.commitmentFor(address(123), TEXT, SECRET), "author binding");
        CalledIt other = new CalledIt();
        require(hash != other.commitmentFor(address(this), TEXT, SECRET), "contract binding");
        vm.chainId(block.chainid + 1);
        require(hash != target.commitmentFor(address(this), TEXT, SECRET), "chain binding");
    }

    function testRejectOversizedPrediction() public {
        string memory text = new string(1121);
        bytes32 hash = target.commitmentFor(address(this), text, SECRET);
        uint256 id = target.seal(hash, 1100);
        vm.warp(1100);
        vm.expectRevert(CalledIt.InvalidPrediction.selector);
        target.reveal(id, text, SECRET);
    }

    function testFuzzSealReveal(bytes32 secret, uint32 delay) public {
        uint64 deadline = uint64(block.timestamp + uint256(delay) + 1);
        bytes32 hash = target.commitmentFor(address(this), TEXT, secret);
        uint256 id = target.seal(hash, deadline);
        vm.warp(deadline);
        target.reveal(id, TEXT, secret);
        (,,, bool revealed) = target.predictions(id);
        require(revealed, "fuzz reveal");
    }
}
