require('dotenv').config();
const { ethers } = require('ethers');

// Mock the bot's entry analysis functions
async function debugEntryAnalysis() {
  console.log('🔍 DEBUGGING SMART ENTRY ANALYSIS\n');
  console.log('=' .repeat(50));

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
    const tick = slot0.tick;
    
    // Mock poolState
    const poolState = {
      tick: tick,
      bnbPriceUsd: 600, // Mock price
      currentPrice: null // This was causing issues
    };

    console.log('📊 Pool State:');
    console.log(`   Tick: ${poolState.tick}`);
    console.log(`   BNB Price: $${poolState.bnbPriceUsd}`);

    console.log('\n🔍 ENTRY CHECKS:');
    console.log('-' .repeat(30));

    // Check 1: Volume conditions
    console.log('1️⃣ VOLUME CHECK:');
    if (!poolState.tick && poolState.tick !== 0) {
      console.log('   ❌ FAIL: No valid tick data');
    } else if (poolState.tick > -80000 && poolState.tick < -50000) {
      console.log(`   ✅ PASS: Tick in trading range: ${poolState.tick}`);
    } else {
      console.log(`   ❌ FAIL: Tick outside optimal range: ${poolState.tick}`);
    }

    // Check 2: Price ranging (volatility)
    console.log('\n2️⃣ PRICE RANGING CHECK:');
    const volatility = 2.5; // Mock low volatility
    if (volatility < 5) {
      console.log(`   ✅ PASS: Low volatility: ${volatility}%`);
    } else {
      console.log(`   ❌ FAIL: High volatility: ${volatility}%`);
    }

    // Check 3: Gas sustainability
    console.log('\n3️⃣ SUSTAINABILITY CHECK:');
    const gasPrice = await provider.getGasPrice();
    const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
    if (gasGwei <= 10) {
      console.log(`   ✅ PASS: Reasonable gas: ${gasGwei.toFixed(2)} Gwei`);
    } else {
      console.log(`   ❌ FAIL: High gas: ${gasGwei.toFixed(2)} Gwei`);
    }

    // Check 4: Asset holding comfort
    console.log('\n4️⃣ ASSET HOLDING CHECK:');
    console.log('   ✅ PASS: USDT/WBNB pair (stable/volatile mix)');

    // Check 5: Catalyst timing
    console.log('\n5️⃣ CATALYST TIMING CHECK:');
    const blockNumber = await provider.getBlockNumber();
    if (blockNumber > 0) {
      console.log(`   ✅ PASS: Market conditions accessible (block ${blockNumber})`);
    } else {
      console.log('   ❌ FAIL: Unable to access market data');
    }

    // Overall result
    const allPass = (
      poolState.tick > -80000 && poolState.tick < -50000 &&
      volatility < 5 &&
      gasGwei <= 10 &&
      blockNumber > 0
    );

    console.log('\n🎯 OVERALL RESULT:');
    console.log(allPass ? '✅ ALL CHECKS PASS - Bot should create position!' : '❌ SOME CHECKS FAILING');

    if (!allPass) {
      console.log('\n🔧 Issues to fix:');
      if (!(poolState.tick > -80000 && poolState.tick < -50000)) {
        console.log('   - Volume check failing');
      }
      if (!(volatility < 5)) {
        console.log('   - Volatility check failing');
      }
      if (!(gasGwei <= 10)) {
        console.log('   - Gas check failing');
      }
      if (!(blockNumber > 0)) {
        console.log('   - Market access failing');
      }
    }

  } catch (error) {
    console.error('❌ Debug error:', error.message);
  }
}

debugEntryAnalysis();
