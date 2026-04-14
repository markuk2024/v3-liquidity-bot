require('dotenv').config();

const { ethers } = require('ethers');

async function cleanupEmptyPosition() {
  console.log('🧹 CLEANING UP EMPTY POSITION\n');
  console.log('='.repeat(50));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
        "function burn(uint256 tokenId) external payable"
      ],
      wallet
    );

    // Target the empty position with fees
    const tokenId = 6688616;
    const position = await positionManager.positions(tokenId);
    
    console.log(`🔍 Position ${tokenId}:`);
    console.log(`   Liquidity: ${position.liquidity.toString()}`);
    console.log(`   Fees: USDT ${ethers.utils.formatUnits(position.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position.tokensOwed1)}`);

    // Collect fees
    if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
      console.log(`\n💰 Collecting fees...`);
      const collectParams = {
        tokenId: tokenId,
        recipient: wallet.address,
        amount0Max: position.tokensOwed0,
        amount1Max: position.tokensOwed1
      };

      const collectTx = await positionManager.collect(collectParams);
      console.log(`   ✅ Collect transaction: ${collectTx.hash}`);
      await collectTx.wait();

      console.log(`   💰 Collected: USDT ${ethers.utils.formatUnits(position.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position.tokensOwed1)}`);
    }

    // Burn empty position
    console.log(`\n🔥 Burning empty position...`);
    const burnTx = await positionManager.burn(tokenId);
    console.log(`   ✅ Burn transaction: ${burnTx.hash}`);
    await burnTx.wait();

    console.log(`\n🎉 SUCCESS! Empty position cleaned up`);
    console.log(`   ✅ Now should have 1 active position (6709689)`);

  } catch (error) {
    console.error('❌ Failed:', error.message);
  }
}

cleanupEmptyPosition();
