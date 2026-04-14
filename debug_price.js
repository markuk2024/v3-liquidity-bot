require('dotenv').config();
const { ethers } = require('ethers');

async function debugPriceCalculation() {
  console.log('🔍 DEBUGGING PRICE CALCULATION\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  
  try {
    // Get pool state like the bot does
    const poolAddress = "0x172fcD41E0913e95784454622d1c3724f546f849";
    const poolContract = new ethers.Contract(
      poolAddress,
      ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
      provider
    );

    const slot0 = await poolContract.slot0();
    const sqrtPrice = slot0.sqrtPriceX96;
    const tick = slot0.tick;
    
    console.log(`📊 Raw Pool Data:`);
    console.log(`   sqrtPriceX96: ${sqrtPrice.toString()}`);
    console.log(`   tick: ${tick}`);

    // Calculate price different ways
    console.log(`\n🔢 Price Calculations:`);
    
    // Method 1: Using sqrtPrice (like the bot might be doing)
    const price1 = (sqrtPrice * sqrtPrice) / (2 ** 192);
    console.log(`   Method 1 (sqrtPrice): ${price1.toString()}`);
    console.log(`   Formatted: ${ethers.utils.formatUnits(price1, 18)}`);

    // Method 2: Using tick approximation
    const price2 = Math.pow(1.0001, tick);
    console.log(`   Method 2 (tick): ${price2}`);

    // Method 3: Simplified check
    const price3 = parseFloat(ethers.utils.formatUnits(price1, 18));
    console.log(`   Method 3 (formatted): ${price3}`);

    // Check against volume check ranges
    console.log(`\n🎯 Range Checks:`);
    console.log(`   Old range (0.01-0.1): ${price3 > 0.01 && price3 < 0.1 ? '✅ PASS' : '❌ FAIL'}`);
    console.log(`   New range (0.001-1.0): ${price3 > 0.001 && price3 < 1.0 ? '✅ PASS' : '❌ FAIL'}`);

    // What the bot is probably getting
    const botPrice = price3; // This is likely what poolState.currentPrice is
    console.log(`\n🤖 Bot's currentPrice: ${botPrice}`);
    
    if (botPrice > 0.001 && botPrice < 1.0) {
      console.log(`✅ Volume check should PASS now!`);
    } else {
      console.log(`❌ Still failing - need wider range or different calculation`);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

debugPriceCalculation();
