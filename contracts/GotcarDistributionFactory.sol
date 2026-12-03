// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;
import {VestingWallet} from "@openzeppelin/contracts/finance/VestingWallet.sol";
import {VestingWalletCliff} from "@openzeppelin/contracts/finance/VestingWalletCliff.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract GotcarVestingWallet is VestingWalletCliff {
    constructor(address beneficiary, uint64 start_, uint64 duration_, uint64 cliff_)
        VestingWallet(beneficiary, start_, duration_) VestingWalletCliff(cliff_) {}
}

/// A fixed administrator funds immutable schedules; no upgrade or admin withdrawal.
contract GotcarDistributionFactory is ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public immutable admin;
    IERC20 public immutable token;
    uint256 public constant MAX_BATCH_SIZE = 10;
    mapping(bytes32 => bytes32) public batchDigest;
    struct Entry { address beneficiary; uint256 amount; uint64 start; uint64 duration; uint64 cliff; uint8 mode; }
    event AllocationCreated(bytes32 indexed batchId, uint256 index, address indexed wallet, address indexed beneficiary, uint256 amount, uint64 start, uint64 duration, uint64 cliff, uint8 mode);
    event BatchCreated(bytes32 indexed batchId, bytes32 digest, uint256 count, uint256 total);
    constructor(address admin_, address token_) {
        require(admin_ != address(0) && token_ != address(0) && token_.code.length > 0, "invalid configuration");
        admin = admin_; token = IERC20(token_);
    }
    function createBatch(bytes32 batchId, Entry[] calldata entries) external nonReentrant {
        require(msg.sender == admin, "administrator only");
        require(batchId != bytes32(0) && batchDigest[batchId] == bytes32(0), "batch already used");
        require(entries.length > 0 && entries.length <= MAX_BATCH_SIZE, "batch size");
        uint256 total;
        for (uint256 i; i < entries.length; ++i) {
            Entry calldata e = entries[i];
            require(e.beneficiary != address(0) && e.beneficiary != address(this) && e.amount > 0, "invalid recipient or amount");
            require(e.mode <= 3 && uint256(e.start) + e.duration <= type(uint64).max && e.cliff <= e.duration, "invalid schedule");
            if (e.mode == 0) require(e.duration == 0 && e.cliff == 0, "invalid lockup");
            else require(e.duration > 0 && (e.mode == 3 || e.cliff == 0), "invalid vesting");
            total += e.amount;
        }
        bytes32 digest = keccak256(abi.encode(entries));
        batchDigest[batchId] = digest;
        token.safeTransferFrom(msg.sender, address(this), total);
        for (uint256 i; i < entries.length; ++i) {
            Entry calldata e = entries[i];
            GotcarVestingWallet wallet = new GotcarVestingWallet(e.beneficiary, e.start, e.duration, e.cliff);
            token.safeTransfer(address(wallet), e.amount);
            require(token.balanceOf(address(wallet)) == e.amount, "deposit mismatch");
            emit AllocationCreated(batchId, i, address(wallet), e.beneficiary, e.amount, e.start, e.duration, e.cliff, e.mode);
        }
        emit BatchCreated(batchId, digest, entries.length, total);
    }
}
