require('dotenv').config();
const { ethers } = require('ethers');

// Manually remove specific positions
async function manualRemovePositions() {
  console.log('🎯 MANUALLY REMOVING SPECIFIC POSITIONS\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline) params) external payable returns (uint128 amount0, uint128 amount1)",
      "function burn(uint256 tokenId) external payable",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    wallet
  );

  // Keep positions with value, remove only empty ones
  // Keep: 5031327 (has fees), 6451159 (has fees), 6187271 (has fees), 6465467 (has liquidity)
  const positionsToRemove = [
    "5048647", "5049008", "5083176", "5086243", "5104495", "6451144", "6462572"
  ];

  for (const tokenIdStr of positionsToRemove) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      console.log(`🗑️ Removing position ${tokenId}...`);

      // Collect fees
      const collectParams = {
        tokenId: tokenId,
        recipient: wallet.address,
        amount0Max: ethers.constants.MaxUint128,
        amount1Max: ethers.constants.MaxUint128
      };

      try {
        const collectTx = await positionManager.collect(collectParams);
        await collectTx.wait();
        console.log(`   💰 Collected fees`);
      } catch (error) {
        console.log(`   ℹ️ No fees to collect`);
      }

      // Get position
      const position = await positionManager.positions(tokenId);

      if (position.liquidity.gt(0)) {
        // Decrease liquidity
        const deadline = Math.floor(Date.now() / 1000) + 300;
        const decreaseParams = {
          tokenId: tokenId,
          liquidity: position.liquidity,
          amount0Min: 0,
          amount1Min: 0,
          deadline: deadline
        };

        const decreaseTx = await positionManager.decreaseLiquidity(decreaseParams);
        await decreaseTx.wait();
        console.log(`   🔄 Removed liquidity`);
      }

      // Burn
      const burnTx = await positionManager.burn(tokenId);
      await burnTx.wait();
      console.log(`   🔥 Burned position ${tokenId}\n`);

    } catch (error) {
      console.log(`❌ Error removing ${tokenIdStr}:`, error.message);
    }
  }

  console.log('✅ Manual removal complete!');
}

manualRemovePositions();
