require('dotenv').config();
const { ethers } = require('ethers');

// Calculate range based on user's preference
async function calculateUserRange() {
  console.log('🎯 CALCULATING YOUR RANGE STRATEGY\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  try {
    // Get current price
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log(`📊 Current USDT/WBNB Price: ${currentPrice.toFixed(6)}\n`);

    // Strategy 1: ±5% initial range
    console.log('🎯 STRATEGY 1: Initial ±5% Range');
    const initialCenter = currentPrice;
    const initialMin = initialCenter * 0.95;
    const initialMax = initialCenter * 1.05;
    console.log(`   Center: ${initialCenter.toFixed(6)}`);
    console.log(`   Range: ${initialMin.toFixed(6)} - ${initialMax.toFixed(6)}`);
    console.log(`   Width: ±5% (10% total)\n`);

    // Strategy 2: If rebalancing needed - shift entire range by ±2%
    console.log('🔄 STRATEGY 2: If rebalancing upward (+2% shift)');
    const shiftedCenter = currentPrice * 1.02; // +2% shift
    const shiftedMin = shiftedCenter * 0.95;   // Still ±5% from new center
    const shiftedMax = shiftedCenter * 1.05;
    console.log(`   New Center: ${shiftedCenter.toFixed(6)} (+2%)`);
    console.log(`   New Range: ${shiftedMin.toFixed(6)} - ${shiftedMax.toFixed(6)}`);
    console.log(`   Width: Still ±5% (10% total), just shifted\n`);

    // Alternative: Keep same width, just shift the range
    console.log('🔄 ALTERNATIVE: Shift existing ±5% range by +2%');
    const altMin = initialMin * 1.02;  // Shift entire range up by 2%
    const altMax = initialMax * 1.02;
    console.log(`   Shifted Range: ${altMin.toFixed(6)} - ${altMax.toFixed(6)}`);
    console.log(`   Width: Still ±5% (10% total), shifted up by 2%\n`);

    console.log('💡 RECOMMENDED: Use Strategy 2 (shift center, keep ±5% width)');
    console.log('   This anticipates trend continuation while maintaining optimal width');

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

calculateUserRange();
