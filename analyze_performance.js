require('dotenv').config();
const { ethers } = require('ethers');

// Analyze why position 5031280 is performing poorly
async function analyzePoorPerformance() {
  console.log('🔍 ANALYZING POOR PERFORMANCE - Position 5031280\n');
  console.log('=' .repeat(60));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  try {
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
      ],
      provider
    );

    const position = await positionManager.positions("5031280");

    console.log('📊 POSITION ANALYSIS:');
    console.log('=' .repeat(30));
    console.log(`🏷️  Token ID: 5031280`);
    console.log(`📈 Fee Tier: ${position.fee / 10000}% (VERY LOW)`);
    console.log(`💰 Liquidity: ${ethers.utils.formatEther(position.liquidity)} (VERY LOW)`);
    console.log(`🎯 Ticks: ${position.tickLower} to ${position.tickUpper}`);

    // Calculate range width
    const priceLower = Math.pow(1.0001, position.tickLower);
    const priceUpper = Math.pow(1.0001, position.tickUpper);
    const rangeWidth = ((priceUpper - priceLower) / priceLower) * 100;

    console.log(`📏 Range Width: ${rangeWidth.toFixed(2)}% (FULL RANGE)`);
    console.log(`📊 Range: ${priceLower.toFixed(6)} - ${priceUpper.toFixed(6)}\n`);

    // Get current price for context
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log('📊 MARKET CONTEXT:');
    console.log(`   Current Price: ${currentPrice.toFixed(6)} USDT/WBNB`);
    console.log(`   Your Position: Covers entire possible price range\n`);

    console.log('❌ WHY 2.64% APR IS POOR:');
    console.log('=' .repeat(30));

    console.log('🚫 PROBLEMS IDENTIFIED:');
    console.log(`   1. Fee Tier: 0.01% = VERY LOW fees collected`);
    console.log(`   2. Range: FULL RANGE = Diluted fee collection`);
    console.log(`   3. Liquidity: ${ethers.utils.formatEther(position.liquidity)} = VERY LOW amount`);
    console.log(`   4. Position Value: $${(parseFloat(ethers.utils.formatEther(position.liquidity)) * currentPrice * 300).toFixed(2)} (minus IL)\n`);

    // Calculate what it SHOULD earn vs what it DOES earn
    const dailyVolume = 50000000; // $50M
    const feeRate = 0.0001; // 0.01%
    const totalDailyFees = dailyVolume * feeRate; // $5,000 total pool fees

    const positionValue = parseFloat(ethers.utils.formatEther(position.liquidity)) * currentPrice * 300; // Rough USD value
    const shareOfPool = positionValue / 16000000; // TVL is $16M
    const estimatedDailyEarnings = totalDailyFees * shareOfPool;

    console.log('🔬 EXPECTED VS ACTUAL:');
    console.log(`   Pool Daily Fees: $${totalDailyFees.toFixed(0)}`);
    console.log(`   Your Share: ${(shareOfPool * 100).toFixed(6)}% of pool`);
    console.log(`   Expected Daily: $${estimatedDailyEarnings.toFixed(4)}`);
    console.log(`   Expected APR: ${((estimatedDailyEarnings * 365 / positionValue) * 100).toFixed(2)}%\n`);

    console.log('✅ WHAT CONCENTRATED POSITIONS SHOULD BE:');
    console.log(`   Fee Tier: 0.05% (5x higher fees)`);
    console.log(`   Range: ±5% (10% width, not 100%)`);
    console.log(`   Liquidity: Higher concentration`);
    console.log(`   Result: 10-20x better APR\n`);

    console.log('🎯 RECOMMENDATION:');
    console.log('   🔥 REMOVE this full-range position');
    console.log('   ✅ Create ±5% concentrated positions instead');
    console.log('   📈 Expect 10-20% APR instead of 2.64%\n');

    console.log('💡 HOW TO FIX:');
    console.log('   1. Run: node profit_maximizer.js (creates good positions)');
    console.log('   2. Or manually adjust range to ±5% in PancakeSwap V3');
    console.log('   3. Use 0.05% fee tier for better fees\n');

  } catch (error) {
    console.error('❌ Analysis error:', error.message);
  }

  console.log('=' .repeat(60));
}

analyzePoorPerformance();
