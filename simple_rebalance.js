require('dotenv').config();
const { ethers } = require('ethers');

// Simple rebalance for position 5029072
async function simpleRebalance() {
  console.log('🔧 SIMPLE REBALANCE - Position 5029072\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const tokenId = ethers.BigNumber.from("5029072");

  try {
    // Get current price to determine shift
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log(`📊 Current USDT/WBNB price: ${currentPrice.toFixed(6)}`);
    console.log(`🎯 Shifting range +2% to anticipate upward movement`);

    // New center price (+2% shift)
    const newCenter = currentPrice * 1.02;
    const rangeWidth = 0.05; // ±5%

    const minPrice = newCenter * (1 - rangeWidth);
    const maxPrice = newCenter * (1 + rangeWidth);

    const tickLower = Math.floor(Math.log(minPrice) / Math.log(1.0001));
    const tickUpper = Math.ceil(Math.log(maxPrice) / Math.log(1.0001));

    console.log(`📏 New range: ${minPrice.toFixed(6)} - ${maxPrice.toFixed(6)}`);
    console.log(`🎯 New ticks: ${tickLower} - ${tickUpper}\n`);

    // Manual PancakeSwap V3 rebalancing instructions
    console.log('📋 MANUAL REBALANCING INSTRUCTIONS:');
    console.log('=' .repeat(50));
    console.log('1. Go to: https://pancakeswap.finance/add/0x55d398326f99059fF775485246999027B3197955/0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
    console.log('2. Connect your wallet');
    console.log('3. Click on your position (Token ID: 5029072)');
    console.log('4. Click "Adjust"');
    console.log('5. Set new price range:');
    console.log(`   - Min Price: ${minPrice.toFixed(6)}`);
    console.log(`   - Max Price: ${maxPrice.toFixed(6)}`);
    console.log('6. Click "Update"');
    console.log('\nThis will automatically:');
    console.log('✅ Collect fees');
    console.log('🔄 Remove old liquidity');
    console.log('🏊 Add new liquidity in shifted range');
    console.log('🎯 Keep earning fees optimally');

  } catch (error) {
    console.error('❌ Error calculating new range:', error.message);
  }
}

simpleRebalance();
