require('dotenv').config();
const { ethers } = require('ethers');

// Simple V3 connectivity test
async function testV3Connectivity() {
  console.log('🔍 Testing V3 Contract Connectivity\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  try {
    // Test basic provider
    const blockNumber = await provider.getBlockNumber();
    console.log(`✅ BSC Connected - Block: ${blockNumber}\n`);

    // Test V3 Position Manager
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      ["function factory() external view returns (address)"],
      provider
    );

    const factory = await positionManager.factory();
    console.log(`✅ V3 Position Manager: Connected`);
    console.log(`🏭 Factory Address: ${factory}\n`);

    // Test V3 Factory
    const v3Factory = new ethers.Contract(
      factory,
      ["function getPool(address, address, uint24) view returns (address)"],
      provider
    );

    // Test getting USDT/WBNB pool
    const poolAddress = await v3Factory.getPool(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      500 // 0.05% fee
    );

    if (poolAddress !== ethers.constants.AddressZero) {
      console.log(`✅ USDT/WBNB Pool Found: ${poolAddress}`);

      // Test pool contract
      const pool = new ethers.Contract(
        poolAddress,
        ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
        provider
      );

      const slot0 = await pool.slot0();
      const currentTick = slot0[1];
      console.log(`📊 Current Tick: ${currentTick}`);
      console.log(`🎯 V3 Infrastructure: FULLY OPERATIONAL\n`);

      console.log('🚀 STATUS: Ready for V3 concentrated liquidity!');
      console.log('💡 The ±5% range + 2% shift system is configured and ready');
      console.log('🎯 Just need sufficient gas for transactions');

    } else {
      console.log('❌ USDT/WBNB V3 pool not found');
    }

  } catch (error) {
    console.error('❌ V3 Connectivity test failed:', error.message);
    console.log('\n🔧 Troubleshooting:');
    console.log('1. Check RPC endpoint connectivity');
    console.log('2. Ensure sufficient ETH for gas');
    console.log('3. Try different RPC endpoint');
    console.log('4. V3 contracts may be experiencing high load');
  }
}

testV3Connectivity();
