require('dotenv').config();
const { ethers } = require('ethers');

// Calculate required range for target APR
async function calculateRequiredRange(targetDailyAPR = 0.003) { // 0.3% daily
  console.log(`🎯 CALCULATING RANGE FOR ${targetDailyAPR * 100}% DAILY APR\n`);
  console.log('=' .repeat(60));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  try {
    // USDT/WBNB pool data
    const poolAddress = "0x36696169C63e42cd08ce11f5deeBbCeBae652050";
    const pool = new ethers.Contract(
      poolAddress,
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );

    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log(`📊 Current USDT/WBNB Price: ${currentPrice.toFixed(6)}\n`);

    // Pool metrics (approximate)
    const dailyVolume = 50000000; // $50M daily
    const feeRate = 0.0005; // 0.05%
    const avgPositionValue = 10; // $10 position

    console.log('📈 POOL METRICS:');
    console.log(`   Daily Volume: $${(dailyVolume/1000000).toFixed(0)}M`);
    console.log(`   Fee Rate: ${(feeRate * 100).toFixed(2)}%`);
    console.log(`   Avg Position: $${avgPositionValue}`);
    console.log(`   Target Daily APR: ${(targetDailyAPR * 100).toFixed(1)}%\n`);

    // Calculate properly
    // Total daily fees in pool: volume * fee_rate
    const totalDailyFees = dailyVolume * feeRate; // $25,000

    // Target earnings for position: position_value * target_APR
    const targetEarnings = avgPositionValue * targetDailyAPR; // $0.03

    // Your share of pool needed: target_earnings / total_fees
    const poolShareNeeded = targetEarnings / totalDailyFees;

    // For concentrated liquidity: concentration ≈ 1 / range_width
    // But more accurately: share ≈ range_width / full_range_width
    // Since full range is ~1000% (price can vary 10x), your share ≈ range_width_percent / 1000

    const fullRangeWidth = 10; // Price can vary ~10x in crypto
    const rangeWidthPercent = poolShareNeeded * fullRangeWidth * 100;

    console.log('🔬 CALCULATION BREAKDOWN:');
    console.log(`   Total Pool Fees: $${totalDailyFees.toFixed(0)}/day`);
    console.log(`   Target Earnings: $${targetEarnings.toFixed(4)}/day`);
    console.log(`   Pool Share Needed: ${(poolShareNeeded * 100).toFixed(6)}%`);
    console.log(`   Full Range Width: ${fullRangeWidth}x price variation\n`);

    console.log('📏 REQUIRED RANGE:');
    console.log(`   Width: ${(rangeWidthPercent).toFixed(4)}%`);
    console.log(`   (= ${(rangeWidthPercent/2).toFixed(4)}% above/below center)\n`);

    // Show actual price range
    const halfWidth = rangeWidthPercent / 2 / 100; // Convert to decimal
    const minPrice = currentPrice * (1 - halfWidth);
    const maxPrice = currentPrice * (1 + halfWidth);

    console.log('💰 PRICE RANGE EXAMPLE:');
    console.log(`   Min Price: ${minPrice.toFixed(6)} USDT/WBNB`);
    console.log(`   Max Price: ${maxPrice.toFixed(6)} USDT/WBNB`);
    console.log(`   Center: ${currentPrice.toFixed(6)} USDT/WBNB\n`);

    // Calculate ticks
    const tickLower = Math.floor(Math.log(minPrice) / Math.log(1.0001));
    const tickUpper = Math.ceil(Math.log(maxPrice) / Math.log(1.0001));

    console.log('🎯 TICK RANGE:');
    console.log(`   Lower Tick: ${tickLower}`);
    console.log(`   Upper Tick: ${tickUpper}`);
    console.log(`   Tick Span: ${tickUpper - tickLower}\n`);

    // Realistic assessment
    console.log('⚠️  REALITY CHECK:');
    console.log(`   📈 Theoretical APR: ${(targetDailyAPR * 365 * 100).toFixed(0)}% annually`);
    console.log(`   🎯 Range Width: ${(rangeWidthPercent * 100).toFixed(4)}%`);
    console.log(`   ⚡ Rebalancing: Every few hours likely`);
    console.log(`   💸 Gas Costs: High frequency rebalancing`);
    console.log(`   📊 IL Risk: Very high with such narrow ranges\n`);

    console.log('💡 PRACTICAL ALTERNATIVES:');
    const alternatives = [
      { apr: 0.001, label: '0.1% Daily (36% APR)' },
      { apr: 0.0003, label: '0.03% Daily (11% APR)' },
      { apr: 0.0001, label: '0.01% Daily (4% APR)' }
    ];

    alternatives.forEach(alt => {
      const altEarnings = avgPositionValue * alt.apr;
      const altShare = altEarnings / totalDailyFees;
      const altRangeWidth = altShare * fullRangeWidth * 100;
      console.log(`   ${alt.apr >= 0.0003 ? '🟢' : alt.apr >= 0.0001 ? '🟡' : '🔴'} ${alt.label}: ${altRangeWidth.toFixed(4)}% range`);
    });
    console.log('   (current ±5% gives ~0.01% daily)\n');

    console.log('🎯 CONCLUSION:');
    console.log(`   For ${(targetDailyAPR * 100).toFixed(1)}% daily APR, you need:`);
    console.log(`   📏 Range Width: ${(rangeWidthPercent * 100).toFixed(4)}%`);
    console.log(`   ⏰ Rebalancing: Very frequent (every few hours)`);
    console.log(`   💰 Gas Costs: Will eat into profits`);
    console.log(`   🎲 Risk: Extremely high IL and execution risk\n`);

  } catch (error) {
    console.error('❌ Calculation error:', error.message);
  }

  console.log('=' .repeat(60));
}

calculateRequiredRange(0.003); // 0.3% daily
