require('dotenv').config();
const { ethers } = require('ethers');

async function checkCurrentEntryConditions() {
  console.log('🔍 CHECKING CURRENT ENTRY CONDITIONS\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  
  try {
    // Current time
    const now = new Date();
    const hour = now.getUTCHours();
    console.log(`🕐 Current time: ${hour}:00 UTC`);
    
    // Catalyst timing check
    if (hour >= 8 && hour <= 18) {
      console.log('❌ CATALYST TIMING: High volatility hours (8am-6pm UTC)');
    } else {
      console.log('✅ CATALYST TIMING: Optimal timing');
    }

    // Gas price check
    const gasPrice = await provider.getGasPrice();
    const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
    console.log(`⛽ Gas price: ${gasGwei.toFixed(2)} Gwei`);
    
    if (gasGwei > 10) {
      console.log('❌ SUSTAINABILITY: High gas (>10 Gwei)');
    } else {
      console.log('✅ SUSTAINABILITY: Reasonable gas');
    }

    // Get pool state for price check
    const poolAddress = "0x172fcD41E0913e95784454622d1c3724f546f849";
    const poolContract = new ethers.Contract(
      poolAddress,
      ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
      provider
    );

    const slot0 = await poolContract.slot0();
    const tick = slot0.tick;
    
    // Use tick as price indicator (simpler)
    console.log(`💰 Current tick: ${tick}`);
    
    // Check if tick is in reasonable range (simplified check)
    if (tick > -70000 && tick < -60000) {
      console.log('✅ VOLUME: Tick in reasonable range');
      const priceOK = true;
    } else {
      console.log('❌ VOLUME: Tick outside optimal range');
      const priceOK = false;
    }

    // Summary
    console.log('\n📊 ENTRY READINESS:');
    const timingOK = !(hour >= 8 && hour <= 18);
    const gasOK = gasGwei <= 10;
    const priceOK = tick > -70000 && tick < -60000;
    
    if (timingOK && gasOK && priceOK) {
      console.log('🚀 READY: All conditions met - Bot should create position!');
    } else {
      console.log('⏳ WAITING: Some conditions not met:');
      if (!timingOK) console.log('   - Wrong time window');
      if (!gasOK) console.log('   - Gas too high');
      if (!priceOK) console.log('   - Price out of range');
    }

  } catch (error) {
    console.error('❌ Error checking conditions:', error.message);
  }
}

checkCurrentEntryConditions();
