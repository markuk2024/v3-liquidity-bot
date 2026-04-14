require('dotenv').config();
const { ethers } = require('ethers');

async function quickStatusCheck() {
  console.log('🔍 QUICK BOT STATUS CHECK\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  try {
    // Current time
    const now = new Date();
    const hour = now.getUTCHours();
    console.log(`🕐 Time: ${hour}:00 UTC`);
    
    // Entry timing - removed time restriction
    console.log(`⏰ Entry timing: ✅ NO TIME RESTRICTION`);

    // Gas price
    const gasPrice = await provider.getGasPrice();
    const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
    console.log(`⛽ Gas: ${gasGwei.toFixed(2)} Gwei ${gasGwei <= 10 ? '✅' : '❌'}`);

    // Pool tick
    const poolContract = new ethers.Contract(
      "0x172fcD41E0913e95784454622d1c3724f546f849",
      ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
      provider
    );

    const slot0 = await poolContract.slot0();
    const tick = slot0.tick;
    const priceOK = tick > -70000 && tick < -60000;
    console.log(`💰 Tick: ${tick} ${priceOK ? '✅' : '❌'}`);

    // Check positions
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      ["function balanceOf(address owner) external view returns (uint256)"],
      provider
    );

    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(` Positions: ${positionCount} total`);

    // Overall status
    const allOK = gasGwei <= 10 && priceOK;
    console.log(`\n Overall Status: ${allOK ? ' READY TO CREATE' : ' WAITING'}`);

    if (!allOK) {
      console.log('\n Issues to resolve:');
      if (gasGwei > 10) console.log('   - Gas too high');
      if (!priceOK) console.log('   - Price out of range');
    } else if (positionCount === 0) {
      console.log('\n Bot should create position NOW!');
    } else {
      console.log('\n Bot has positions to monitor');
    }

  } catch (error) {
    console.error(' Error:', error.message);
  }
}

quickStatusCheck();
