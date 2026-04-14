require('dotenv').config();
const { ethers } = require('ethers');

// Check what fees/liquidity will be collected before removal
async function checkPositionValues() {
  console.log('💰 CHECKING POSITION VALUES BEFORE REMOVAL\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    wallet
  );

  // Positions to remove (excluding active 6451159)
  const positionsToCheck = [
    "5104680", "5104759", "5106677", "5161035", "5173171", "5200808", "5213457",
    "5376977", "5468099", "5500179", "5519674", "5565865", "5594822", "5709984",
    "5797994", "5835015", "6049918", "6187271", "6320762", "6338018", "6432447"
  ];

  let totalFeesUSDT = ethers.BigNumber.from(0);
  let totalFeesWBNB = ethers.BigNumber.from(0);
  let totalLiquidityPositions = 0;

  console.log('📊 Position Analysis:');
  console.log('=' .repeat(80));

  for (const tokenIdStr of positionsToCheck) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      const position = await positionManager.positions(tokenId);

      const hasLiquidity = position.liquidity.gt(0);
      const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);

      if (hasLiquidity || hasFees) {
        console.log(`\n🎯 Position ${tokenId}:`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   USDT Fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
        console.log(`   WBNB Fees: ${ethers.utils.formatEther(position.tokensOwed1)}`);

        if (hasLiquidity) totalLiquidityPositions++;
        if (position.tokensOwed0.gt(0)) totalFeesUSDT = totalFeesUSDT.add(position.tokensOwed0);
        if (position.tokensOwed1.gt(0)) totalFeesWBNB = totalFeesWBNB.add(position.tokensOwed1);
      }
    } catch (error) {
      console.log(`❌ Error checking ${tokenIdStr}:`, error.message);
    }
  }

  console.log('\n' + '=' .repeat(80));
  console.log('💰 SUMMARY OF RECOVERABLE VALUE:');
  console.log(`   Positions with liquidity: ${totalLiquidityPositions}`);
  console.log(`   Total USDT fees to collect: ${ethers.utils.formatUnits(totalFeesUSDT, 18)}`);
  console.log(`   Total WBNB fees to collect: ${ethers.utils.formatEther(totalFeesWBNB)}`);
  
  // Estimate USD value (assuming WBNB ~$600)
  const wbnbValue = parseFloat(ethers.utils.formatEther(totalFeesWBNB)) * 600;
  const totalValue = parseFloat(ethers.utils.formatUnits(totalFeesUSDT, 18)) + wbnbValue;
  console.log(`   Estimated total value: $${totalValue.toFixed(2)}`);
  
  if (totalValue > 0) {
    console.log('\n✅ WORTH COLLECTING! Use manual_remove.js to safely recover these funds.');
  } else {
    console.log('\nℹ️ No significant value to recover - mostly empty positions.');
  }
}

checkPositionValues();
