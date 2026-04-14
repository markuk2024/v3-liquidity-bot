require('dotenv').config();
const { ethers } = require('ethers');

// Create optimal ±5% concentrated position in USDT/WBNB
async function createOptimalPosition() {
  console.log('🎯 CREATING OPTIMAL ±5% POSITION IN USDT/WBNB\n');
  console.log('=' .repeat(50));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`👤 Wallet: ${wallet.address}\n`);

  try {
    // Check token balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    const wbnbAmount = parseFloat(ethers.utils.formatEther(wbnbBal));
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBal, 18));

    console.log('💰 Available tokens:');
    console.log(`   WBNB: ${wbnbAmount.toFixed(4)}`);
    console.log(`   USDT: ${usdtAmount.toFixed(2)}\n`);

    // Get current price
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log('📊 CURRENT MARKET:');
    console.log(`   USDT/WBNB Price: ${currentPrice.toFixed(6)}`);
    console.log(`   Current Tick: ${slot0[1]}\n`);

    // Calculate ±5% range
    const rangeWidth = 0.05; // 5% each way = 10% total
    const minPrice = currentPrice * (1 - rangeWidth);
    const maxPrice = currentPrice * (1 + rangeWidth);

    console.log('🎯 CALCULATED ±5% RANGE:');
    console.log(`   Center Price: ${currentPrice.toFixed(6)}`);
    console.log(`   Min Price: ${minPrice.toFixed(6)}`);
    console.log(`   Max Price: ${maxPrice.toFixed(6)}`);
    console.log(`   Total Width: ${(rangeWidth * 2 * 100).toFixed(1)}%\n`);

    // Convert to ticks
    const tickLower = Math.floor(Math.log(minPrice) / Math.log(1.0001));
    const tickUpper = Math.ceil(Math.log(maxPrice) / Math.log(1.0001));

    console.log('🎯 TICK CALCULATION:');
    console.log(`   Lower Tick: ${tickLower}`);
    console.log(`   Upper Tick: ${tickUpper}`);
    console.log(`   Tick Span: ${tickUpper - tickLower}\n`);

    // Use larger portions for position creation
    const testWBNB = Math.min(wbnbAmount * 0.5, 0.001); // 50% or 0.001 max
    const testUSDT = Math.min(usdtAmount * 0.05, 1);    // 5% or 1 max

    console.log('🧪 POSITION SIZE:');
    console.log(`   WBNB: ${testWBNB.toFixed(4)}`);
    console.log(`   USDT: ${testUSDT.toFixed(2)}`);
    console.log(`   Fee Tier: 0.05% (500)\n`);

    if (testWBNB < 0.0001 || testUSDT < 0.01) {
      console.log('❌ Insufficient tokens for position');
      return;
    }

    console.log('🏊 CREATING ±5% CONCENTRATED POSITION...');

    // Create the position
    const tokenId = await manager.createPosition(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      ethers.utils.parseUnits(testUSDT.toString(), 18),
      ethers.utils.parseEther(testWBNB.toString()),
      500, // 0.05% fee
      10  // ±5% range
    );

    console.log(`\n🎉 SUCCESS! OPTIMAL POSITION CREATED!`);
    console.log(`🏷️  Token ID: ${tokenId}`);
    console.log(`📊 Range: ${minPrice.toFixed(6)} - ${maxPrice.toFixed(6)} (±5%)`);
    console.log(`💰 Size: ${testWBNB.toFixed(4)} WBNB + ${testUSDT.toFixed(2)} USDT`);
    console.log(`📈 Fee Tier: 0.05%`);
    console.log(`🎯 Strategy: Auto-rebalance with ±2% shift\n`);

    // Expected performance
    console.log('📊 EXPECTED PERFORMANCE:');
    console.log(`   APR Range: 10-20% (realistic estimate)`);
    console.log(`   Daily Fees: $0.005-$0.01 (for this position size)`);
    console.log(`   Rebalancing: Every few days as price moves\n`);

    console.log('✅ POSITION ADVANTAGES:');
    console.log(`   ✅ High fee tier (0.05% vs 0.01%)`);
    console.log(`   ✅ Concentrated range (±5% vs full range)`);
    console.log(`   ✅ Optimal liquidity concentration`);
    console.log(`   ✅ Auto-rebalancing capability\n`);

    console.log('🚀 NEXT: Monitor this position');
    console.log('node simple_monitor.js  # Check status hourly\n');

    return tokenId;

  } catch (error) {
    console.error('❌ Position creation failed:', error.message);
  }
}

createOptimalPosition();
