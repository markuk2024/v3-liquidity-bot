// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

// Minimal interfaces - no external imports needed
interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
}

interface INonfungiblePositionManager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }
    
    struct IncreaseLiquidityParams {
        uint256 tokenId;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        uint256 deadline;
    }
    
    struct DecreaseLiquidityParams {
        uint256 tokenId;
        uint128 liquidity;
        uint256 amount0Min;
        uint256 amount1Min;
        uint256 deadline;
    }
    
    struct CollectParams {
        uint256 tokenId;
        address recipient;
        uint128 amount0Max;
        uint128 amount1Max;
    }
    
    function positions(uint256 tokenId) external view returns (
        uint96 nonce,
        address operator,
        address token0,
        address token1,
        uint24 fee,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity,
        uint256 feeGrowthInside0LastX128,
        uint256 feeGrowthInside1LastX128,
        uint128 tokensOwed0,
        uint128 tokensOwed1
    );
    
    function mint(MintParams calldata params) external payable returns (
        uint256 tokenId,
        uint128 liquidity,
        uint256 amount0,
        uint256 amount1
    );
    
    function increaseLiquidity(IncreaseLiquidityParams calldata params) external payable returns (
        uint128 liquidity,
        uint256 amount0,
        uint256 amount1
    );
    
    function decreaseLiquidity(DecreaseLiquidityParams calldata params) external payable returns (
        uint256 amount0,
        uint256 amount1
    );
    
    function collect(CollectParams calldata params) external payable returns (
        uint256 amount0,
        uint256 amount1
    );
    
    function burn(uint256 tokenId) external payable;
}

contract V3LiquidityManagerSimple {
    
    INonfungiblePositionManager public immutable positionManager;
    address public owner;
    
    uint256 public constant DEADLINE_OFFSET = 300; // 5 minutes
    
    event PositionRebalanced(
        uint256 indexed oldTokenId,
        uint256 indexed newTokenId,
        address token0,
        address token1,
        uint128 liquidityRemoved,
        uint256 feesCollected0,
        uint256 feesCollected1
    );
    
    event FeesCollected(uint256 indexed tokenId, uint256 amount0, uint256 amount1);
    event LiquidityRemoved(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1);
    event PositionBurned(uint256 indexed tokenId);
    
    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }
    
    constructor(address _positionManager) {
        positionManager = INonfungiblePositionManager(_positionManager);
        owner = msg.sender;
    }
    
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid address");
        owner = newOwner;
    }
    
    /**
     * @notice Atomically rebalance an out-of-range position
     */
    function rebalancePosition(
        uint256 tokenId,
        int24 newTickLower,
        int24 newTickUpper,
        uint256 minAmount0,
        uint256 minAmount1
    ) external onlyOwner returns (uint256 newTokenId) {
        // Get position details
        (
            ,
            ,
            address token0,
            address token1,
            uint24 fee,
            ,
            ,
            uint128 liquidity,
            ,
            ,
            uint128 tokensOwed0,
            uint128 tokensOwed1
        ) = positionManager.positions(tokenId);
        
        require(liquidity > 0, "No liquidity");
        
        // Collect all fees first
        uint256 feesCollected0 = _collectFees(tokenId, tokensOwed0, tokensOwed1);
        
        // Decrease liquidity
        (uint256 amount0, uint256 amount1) = _decreaseLiquidity(tokenId, liquidity, minAmount0, minAmount1);
        
        // Collect any remaining fees
        (,,,,,,,,,, tokensOwed0, tokensOwed1) = positionManager.positions(tokenId);
        if (tokensOwed0 > 0 || tokensOwed1 > 0) {
            _collectFees(tokenId, tokensOwed0, tokensOwed1);
        }
        
        // Burn old position
        _burnPosition(tokenId);
        
        // Create new position
        newTokenId = _mintNewPosition(
            token0,
            token1,
            fee,
            newTickLower,
            newTickUpper,
            amount0,
            amount1,
            minAmount0,
            minAmount1
        );
        
        emit PositionRebalanced(tokenId, newTokenId, token0, token1, liquidity, feesCollected0, amount1);
        return newTokenId;
    }
    
    /**
     * @notice Emergency exit - collect fees, remove liquidity, burn
     */
    function emergencyExit(uint256 tokenId) external onlyOwner {
        (
            ,
            ,
            ,
            ,
            ,
            ,
            ,
            uint128 liquidity,
            ,
            ,
            uint128 tokensOwed0,
            uint128 tokensOwed1
        ) = positionManager.positions(tokenId);
        
        // Collect fees
        _collectFees(tokenId, tokensOwed0, tokensOwed1);
        
        // Remove liquidity
        if (liquidity > 0) {
            _decreaseLiquidity(tokenId, liquidity, 0, 0);
            // Collect remaining
            (,,,,,,,,,, tokensOwed0, tokensOwed1) = positionManager.positions(tokenId);
            if (tokensOwed0 > 0 || tokensOwed1 > 0) {
                _collectFees(tokenId, tokensOwed0, tokensOwed1);
            }
        }
        
        // Burn
        _burnPosition(tokenId);
    }
    
    /**
     * @notice Collect fees from a position
     */
    function collectFees(uint256 tokenId) external onlyOwner {
        (,,,,,,,,,, uint128 tokensOwed0, uint128 tokensOwed1) = positionManager.positions(tokenId);
        if (tokensOwed0 > 0 || tokensOwed1 > 0) {
            _collectFees(tokenId, tokensOwed0, tokensOwed1);
        }
    }
    
    // Internal functions
    
    function _collectFees(uint256 tokenId, uint128 amount0Max, uint128 amount1Max) internal returns (uint256 amount0) {
        INonfungiblePositionManager.CollectParams memory params = INonfungiblePositionManager.CollectParams({
            tokenId: tokenId,
            recipient: address(this),
            amount0Max: amount0Max,
            amount1Max: amount1Max
        });
        
        (amount0, ) = positionManager.collect(params);
        return amount0;
    }
    
    function _decreaseLiquidity(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min) internal returns (uint256 amount0, uint256 amount1) {
        INonfungiblePositionManager.DecreaseLiquidityParams memory params = INonfungiblePositionManager.DecreaseLiquidityParams({
            tokenId: tokenId,
            liquidity: liquidity,
            amount0Min: amount0Min,
            amount1Min: amount1Min,
            deadline: block.timestamp + DEADLINE_OFFSET
        });
        
        (amount0, amount1) = positionManager.decreaseLiquidity(params);
        emit LiquidityRemoved(tokenId, liquidity, amount0, amount1);
        return (amount0, amount1);
    }
    
    function _burnPosition(uint256 tokenId) internal {
        positionManager.burn(tokenId);
        emit PositionBurned(tokenId);
    }
    
    function _mintNewPosition(
        address token0,
        address token1,
        uint24 fee,
        int24 tickLower,
        int24 tickUpper,
        uint256 amount0,
        uint256 amount1,
        uint256 minAmount0,
        uint256 minAmount1
    ) internal returns (uint256 tokenId) {
        // Approve tokens (callers must approve first)
        INonfungiblePositionManager.MintParams memory params = INonfungiblePositionManager.MintParams({
            token0: token0,
            token1: token1,
            fee: fee,
            tickLower: tickLower,
            tickUpper: tickUpper,
            amount0Desired: amount0,
            amount1Desired: amount1,
            amount0Min: minAmount0,
            amount1Min: minAmount1,
            recipient: owner,
            deadline: block.timestamp + DEADLINE_OFFSET
        });
        
        (tokenId, , , ) = positionManager.mint{value: 0}(params);
        require(tokenId > 0, "Mint failed");
        return tokenId;
    }
    
    receive() external payable {}
    fallback() external payable {}
}
