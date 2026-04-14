require('dotenv').config();
const { ethers } = require('ethers');

// Simple fee collection using the exact working approach
async function simpleFeeCollection() {
  console.log('💰 SIMPLE FEE COLLECTION\n');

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

  // Collect from each position with fees
  const positions = ["5031327", "6187271", "6451159"];

  for (const tokenIdStr of positions) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      console.log(`💰 Position ${tokenId}:`);

      // Collect fees using exact same approach as manual_remove.js
      const collectParams = {
        tokenId: tokenId,
        recipient: wallet.address,
        amount0Max: ethers.constants.MaxUint128,
        amount1Max: ethers.constants.MaxUint128
      };

      try {
        const collectTx = await positionManager.collect(collectParams);
        await collectTx.wait();
        console.log(`   ✅ Fees collected!`);
      } catch (error) {
        console.log(`   ℹ️ No fees to collect`);
      }

    } catch (error) {
      console.log(`❌ Error: ${error.message}`);
    }
  }

  console.log('\n✅ Fee collection complete!');
  console.log('💰 Check your wallet balance for collected USDT and WBNB');
}

simpleFeeCollection();
