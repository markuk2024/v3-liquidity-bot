// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@uniswap/v3-core/contracts/interfaces/IUniswapV3Pool.sol";
import "@uniswap/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol";
import "@uniswap/v3-periphery/contracts/interfaces/ISwapRouter.sol";
import "@uniswap/v3-periphery/contracts/libraries/TransferHelper.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

contract V3LiquidityManager is Ownable, ReentrancyGuard {
    
    INonfungiblePositionManager public immutable positionManager;
    ISwapRouter public immutable swapRouter;
    
    uint256 public constant SLIPPAGE_TOLERANCE = 100; // 1% = 100 basis points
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
    
    event FeesCollected(
        uint256 indexed tokenId,
        uint256 amount0,
        uint256 amount1
    );
    
    event LiquidityRemoved(
        uint256 indexed tokenId,
        uint128 liquidity,
        uint256 amount0,
        uint256 amount1
    );
    
    event PositionBurned(uint256 indexed tokenId);
    
    constructor(
        address _positionManager,
        address _swapRouter
    ) {
        positionManager = INonfungiblePositionManager(_positionManager);
        swapRouter = ISwapRouter(_swapRouter);
    }
    
    /**
     * @notice Atomically rebalance an out-of-range position
     * @param tokenId The NFT token ID of the position to rebalance
     * @param newTickLower New lower tick for the position
     * @param newTickUpper New upper tick for the position
     * @param minAmount0 Minimum amount0 to receive (slippage protection)
     * @param minAmount1 Minimum amount1 to receive (slippage protection)
     * @return newTokenId The NFT token ID of the newly created position
     */
    function rebalancePosition(
        uint256 tokenId,
        int24 newTickLower,
        int24 newTickUpper,
        uint256 minAmount0,
        uint256 minAmount1
    ) external onlyOwner nonReentrant returns (uint256 newTokenId) {
        // Step 1: Get position details
        (
            ,
            ,
            address token0,
            address token1,
            uint24 fee,
            int24 tickLower,
            int24 tickUpper,
            uint128 liquidity,
            ,
            ,
            uint128 tokensOwed0,
            uint128 tokensOwed1
        ) = positionManager.positions(tokenId);
        
        require(liquidity > 0, "No liquidity in position");
        
        // Step 2: Collect all fees first
        uint256 feesCollected0 = _collectFees(tokenId, tokensOwed0, tokensOwed1);
        
        // Step 3: Decrease liquidity
        (uint256 amount0, uint256 amount1) = _decreaseLiquidity(tokenId, liquidity, minAmount0, minAmount1);
        
        // Step 4: Collect any remaining fees after liquidity removal
        (, , , , , , , , , , tokensOwed0, tokensOwed1) = positionManager.positions(tokenId);
        if (tokensOwed0 > 0 || tokensOwed1 > 0) {
            _collectFees(tokenId, tokensOwed0, tokensOwed1);
        }
        
        // Step 5: Burn the old position
        _burnPosition(tokenId);
        
        // Step 6: Create new position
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
        
        emit PositionRebalanced(
            tokenId,
            newTokenId,
            token0,
            token1,
            liquidity,
            feesCollected0,
            amount1
        );
        
        return newTokenId;
    }
    
    /**
     * @notice Emergency exit - collect fees, remove liquidity, and burn position
     * @param tokenId The NFT token ID
     */
    function emergencyExit(uint256 tokenId) external onlyOwner nonReentrant {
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
        
        // Remove liquidity if exists
        if (liquidity > 0) {
            _decreaseLiquidity(tokenId, liquidity, 0, 0);
            // Collect any remaining fees
            (, , , , , , , , , , tokensOwed0, tokensOwed1) = positionManager.positions(tokenId);
            if (tokensOwed0 > 0 || tokensOwed1 > 0) {
                _collectFees(tokenId, tokensOwed0, tokensOwed1);
            }
        }
        
        // Burn position
        _burnPosition(tokenId);
        emit PositionBurned(tokenId);
    }
    
    /**
     * @notice Auto-compound fees - collect fees and add to same position
     * @param tokenId The NFT token ID
     */
    function autoCompound(uint256 tokenId) external onlyOwner nonReentrant {
        (
            ,
            ,
            address token0,
            address token1,
            uint24 fee,
            int24 tickLower,
            int24 tickUpper,
            ,
            ,
            ,
            uint128 tokensOwed0,
            uint128 tokensOwed1
        ) = positionManager.positions(tokenId);
        
        // Collect fees
        _collectFees(tokenId, tokensOwed0, tokensOwed1);
        
        // Approve tokens to position manager
        TransferHelper.safeApprove(token0, address(positionManager), tokensOwed0);
        TransferHelper.safeApprove(token1, address(positionManager), tokensOwed1);
        
        // Increase liquidity with collected fees
        INonfungiblePositionManager.IncreaseLiquidityParams memory params = INonfungiblePositionManager.IncreaseLiquidityParams({
            tokenId: tokenId,
            amount0Desired: tokensOwed0,
            amount1Desired: tokensOwed1,
            amount0Min: 0,
            amount1Min: 0,
            deadline: block.timestamp + DEADLINE_OFFSET
        });
        
        (uint128 liquidity, , ) = positionManager.increaseLiquidity(params);
        
        // Revoke approvals
        TransferHelper.safeApprove(token0, address(positionManager), 0);
        TransferHelper.safeApprove(token1, address(positionManager), 0);
        
        require(liquidity > 0, "No liquidity added");
    }
    
    /**
     * @notice Collect fees from multiple positions in one transaction
     * @param tokenIds Array of NFT token IDs
     */
    function batchCollectFees(uint256[] calldata tokenIds) external onlyOwner {
        for (uint i = 0; i < tokenIds.length; i++) {
            (
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                ,
                uint128 tokensOwed0,
                uint128 tokensOwed1
            ) = positionManager.positions(tokenIds[i]);
            
            if (tokensOwed0 > 0 || tokensOwed1 > 0) {
                uint256 amount0 = _collectFees(tokenIds[i], tokensOwed0, tokensOwed1);
                emit FeesCollected(tokenIds[i], amount0, 0);
            }
        }
    }
    
    // Internal functions
    
    function _collectFees(
        uint256 tokenId,
        uint128 amount0Max,
        uint128 amount1Max
    ) internal returns (uint256 amount0) {
        INonfungiblePositionManager.CollectParams memory params = INonfungiblePositionManager.CollectParams({
            tokenId: tokenId,
            recipient: address(this),
            amount0Max: amount0Max,
            amount1Max: amount1Max
        });
        
        (amount0, ) = positionManager.collect(params);
        return amount0;
    }
    
    function _decreaseLiquidity(
        uint256 tokenId,
        uint128 liquidity,
        uint256 amount0Min,
        uint256 amount1Min
    ) internal returns (uint256 amount0, uint256 amount1) {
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
        // Approve tokens
        TransferHelper.safeApprove(token0, address(positionManager), amount0);
        TransferHelper.safeApprove(token1, address(positionManager), amount1);
        
        // Mint new position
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
            recipient: owner(),
            deadline: block.timestamp + DEADLINE_OFFSET
        });
        
        (tokenId, , , ) = positionManager.mint(params);
        
        // Revoke approvals
        TransferHelper.safeApprove(token0, address(positionManager), 0);
        TransferHelper.safeApprove(token1, address(positionManager), 0);
        
        require(tokenId > 0, "Mint failed");
        return tokenId;
    }
    
    /**
     * @notice Rescue any tokens accidentally sent to contract
     */
    function rescueTokens(address token, uint256 amount) external onlyOwner {
        TransferHelper.safeTransfer(token, owner(), amount);
    }
    
    /**
     * @notice Update slippage tolerance
     */
    function updateSlippageTolerance(uint256 newTolerance) external onlyOwner {
        require(newTolerance <= 500, "Max 5% slippage"); // Max 5%
        // This is a placeholder - you'd need to add a state variable
    }
    
    receive() external payable {}
    
    fallback() external payable {}
}
