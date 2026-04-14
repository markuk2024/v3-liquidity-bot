require('dotenv').config();
const { ethers } = require('ethers');

// Find the best trading pairs for concentrated liquidity
async function findBestPairs() {
  console.log('🔍 FINDING BEST PAIRS FOR ±5% CONCENTRATED LIQUIDITY\n');
  console.log('=' .repeat(60));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  // BSC high-volume pairs
  const pairs = [
    {
      name: "USDT/WBNB",
      token0: "0x55d398326f99059fF775485246999027B3197955",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      pool: "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      dailyVolume: 50000000,
      tvl: 16000000
    },
    {
      name: "ETH/WBNB",
      token0: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      pool: "0x8d12A197cB00D4747a1fe03395095ce2A5CC6819",
      dailyVolume: 25000000,
      tvl: 8000000
    },
    {
      name: "BTCB/WBNB",
      token0: "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      pool: "0x61EB789d75A95CAa3fF50ed7E47b96c132fEc082",
      dailyVolume: 15000000,
      tvl: 5000000
    },
    {
      name: "USDC/WBNB",
      token0: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      pool: "0xd99c7F6C65857AC913a8A4dbF6379a8540778c0c",
      dailyVolume: 8000000,
      tvl: 3000000
    },
    {
      name: "CAKE/WBNB",
      token0: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      pool: "0x133B3D95bAD5405d14d53473671200e9342896CC",
      dailyVolume: 6000000,
      tvl: 2500000
    }
  ];

  console.log('📊 PAIR ANALYSIS:');
  console.log('=' .repeat(50));

  const pairAnalysis = [];

  for (const pair of pairs) {
    try {
      console.log(`🔍 Analyzing ${pair.name}...`);

      // Get current price from pool
      const poolContract = new ethers.Contract(
        pair.pool,
        ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
        provider
      );

      const slot0 = await poolContract.slot0();
      const currentTick = slot0[1];
      const currentPrice = Math.pow(1.0001, currentTick);

      // Calculate potential APR for ±5% concentrated position
      const feeRate = 0.0005; // 0.05% fee tier
      const concentrationMultiplier = 10; // ±5% range = ~10x concentration
      const totalDailyFees = pair.dailyVolume * feeRate;
      const concentratedDailyFees = totalDailyFees * concentrationMultiplier;

      // Estimate position value (assume $50 position)
      const positionValue = 50;
      const dailyEarnings = (concentratedDailyFees * positionValue) / pair.tvl;
      const apr = (dailyEarnings * 365 / positionValue) * 100;

      // Volatility assessment (higher = more risk/reward)
      const volatility = pair.name.includes('BTC') || pair.name.includes('ETH') ? 0.8 : 0.4;

      // Overall score
      const score = apr * (1 - volatility * 0.3); // Penalize high volatility

      pairAnalysis.push({
        ...pair,
        currentPrice,
        currentTick,
        estimatedAPR: apr,
        score,
        volatility
      });

      console.log(`   📊 Price: ${currentPrice.toFixed(6)}`);
      console.log(`   💰 Est. APR: ${apr.toFixed(1)}%`);
      console.log(`   📈 Score: ${score.toFixed(1)}\n`);

    } catch (error) {
      console.log(`   ❌ Error analyzing ${pair.name}: Pool may not exist\n`);
    }
  }

  // Sort by score
  pairAnalysis.sort((a, b) => b.score - a.score);

  console.log('🏆 BEST PAIRS RANKING:');
  console.log('=' .repeat(30));

  pairAnalysis.forEach((pair, index) => {
    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '⭐';
    console.log(`${medal} ${pair.name}`);
    console.log(`   📊 Price: ${pair.currentPrice.toFixed(6)}`);
    console.log(`   💰 Est. APR: ${pair.estimatedAPR.toFixed(1)}%`);
    console.log(`   📈 Score: ${pair.score.toFixed(1)}`);
    console.log(`   💹 Daily Volume: $${(pair.dailyVolume/1000000).toFixed(0)}M`);
    console.log(`   💰 TVL: $${(pair.tvl/1000000).toFixed(1)}M\n`);
  });

  // Recommended pair
  const bestPair = pairAnalysis[0];
  console.log('🎯 RECOMMENDED PAIR:');
  console.log('=' .repeat(20));
  console.log(`🥇 ${bestPair.name}`);
  console.log(`📊 Current Price: ${bestPair.currentPrice.toFixed(6)}`);
  console.log(`🎯 ±5% Range: ${(bestPair.currentPrice * 0.95).toFixed(6)} - ${(bestPair.currentPrice * 1.05).toFixed(6)}`);
  console.log(`💰 Expected APR: ${bestPair.estimatedAPR.toFixed(1)}%`);
  console.log(`🎲 Risk Level: ${bestPair.volatility > 0.6 ? 'HIGH' : bestPair.volatility > 0.4 ? 'MEDIUM' : 'LOW'}\n`);

  console.log('🚀 NEXT STEPS:');
  console.log(`   1. Create ±5% position in ${bestPair.name}`);
  console.log(`   2. Use 0.05% fee tier for maximum fees`);
  console.log(`   3. Monitor and rebalance as price moves\n`);

  return bestPair;
}

findBestPairs();
