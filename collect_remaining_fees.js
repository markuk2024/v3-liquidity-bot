require('dotenv').config();
const { ethers } = require('ethers');

// Collect fees from remaining valuable positions
async function collectRemainingFees() {
  console.log('💰 COLLECTING FEES FROM REMAINING POSITIONS\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    wallet
  );

  // Positions with fees to collect
  const positionsWithFees = ["5031327", "6451159", "6187271"];

  for (const tokenIdStr of positionsWithFees) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      console.log(`💰 Collecting fees from position ${tokenId}...`);

      // Check current fees first
      const position = await positionManager.positions(tokenId);
      const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);
      
      if (hasFees) {
        console.log(`   Current fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);
        
        // Collect fees using same approach as manual_remove.js
        const collectParams = {
          tokenId: tokenId,
          recipient: wallet.address,
          amount0Max: ethers.constants.MaxUint128,
          amount1Max: ethers.constants.MaxUint128
        };

        try {
          const collectTx = await positionManager.collect(collectParams);
          await collectTx.wait();
          console.log(`   ✅ Fees collected successfully!`);
        } catch (collectError) {
          console.log(`   ⚠️ Collection error: ${collectError.message}`);
        }
      } else {
        console.log(`   ℹ️ No fees to collect`);
      }

    } catch (error) {
      console.log(`   ❌ Error with ${tokenIdStr}:`, error.message);
    }
  }

  console.log('\n💰 Check your wallet balance for collected fees!');
  console.log('✅ Fee collection complete!');
}

collectRemainingFees();
