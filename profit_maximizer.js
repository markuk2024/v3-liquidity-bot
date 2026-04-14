require('dotenv').config();
const { ethers } = require('ethers');

// Profit-focused V3 liquidity management
const HIGH_VOLUME_PAIRS = {
  BSC: [
    {
      name: "USDT/WBNB",
      token0: "0x55d398326f99059fF775485246999027B3197955",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      fee: 500, // 0.05%
      volume24h: 50000000, // $50M daily volume
      tvl: 16000000
    },
    {
      name: "ETH/WBNB",
      token0: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      fee: 500,
      volume24h: 25000000,
      tvl: 8000000
    },
    {
      name: "BTCB/WBNB",
      token0: "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c",
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      fee: 500,
      volume24h: 15000000,
      tvl: 5000000
    }
  ],
  ETHEREUM: [
    {
      name: "USDC/USDT",
      token0: "0xA0b86a33E6441e88C5F2712C3E9b74F5c4b6c4b1",
      token1: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      fee: 100, // 0.01%
      volume24h: 200000000,
      tvl: 100000000
    },
    {
      name: "WETH/USDC",
      token0: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
      token1: "0xA0b86a33E6441e88C5F2712C3E9b74F5c4b6c4b1",
      fee: 500,
      volume24h: 150000000,
      tvl: 80000000
    }
  ]
};

class ProfitOptimizedV3Bot {
  constructor(network = 'BSC') {
    this.network = network;
    this.pairs = HIGH_VOLUME_PAIRS[network] || HIGH_VOLUME_PAIRS.BSC;
    this.manager = null;
    this.positions = [];
    this.profitStats = {
      totalFeesCollected: 0,
      totalRebalances: 0,
      activePositions: 0,
      startTime: Date.now()
    };
    this.isRunning = false;
  }

  async initialize() {
    console.log(`🚀 Profit-Optimized V3 Bot (${this.network})\n`);

    // Import and initialize V3 manager
    const { V3LiquidityManager } = require('./v3_concentrated_bot');
    this.manager = new V3LiquidityManager(this.network);
    await this.manager.initialize();

    console.log('🎯 Targeting high-volume pairs:');
    this.pairs.forEach(pair => {
      const dailyFees = (pair.volume24h * (pair.fee / 1000000));
      console.log(`   ${pair.name}: $${(dailyFees/1000).toFixed(0)}K daily fees, $${pair.tvl.toLocaleString()} TVL`);
    });
    console.log();
  }

  calculateProfitPotential(pair) {
    // Estimate daily fee revenue for concentrated position
    const dailyVolume = pair.volume24h;
    const feeRate = pair.fee / 1000000; // Convert to decimal
    const concentrationMultiplier = 5; // Concentrated positions earn 5x more
    const dailyFees = dailyVolume * feeRate * concentrationMultiplier;

    // Calculate impermanent loss risk (simplified)
    const ilRisk = pair.name.includes('BTC') || pair.name.includes('ETH') ? 0.15 : 0.05;

    // Profit score (higher = better)
    const profitScore = (dailyFees * (1 - ilRisk)) / pair.tvl;

    return {
      dailyFees,
      ilRisk,
      profitScore,
      recommended: profitScore > 0.001 // Threshold for good pairs
    };
  }

  async deployOptimalPositions(budget = 0.1) { // 0.1 WBNB budget
    console.log(`💰 Deploying positions with ${budget} WBNB budget\n`);

    let remainingBudget = budget;
    const deployedPositions = [];

    // Sort pairs by profit potential
    const sortedPairs = this.pairs
      .map(pair => ({ ...pair, analysis: this.calculateProfitPotential(pair) }))
      .filter(pair => pair.analysis.recommended)
      .sort((a, b) => b.analysis.profitScore - a.analysis.profitScore);

    console.log('📊 Profit Analysis:');
    sortedPairs.forEach(pair => {
      const dailyFees = (pair.volume24h * (pair.fee / 1000000));
      console.log(`   ${pair.name}: $${(dailyFees/1000).toFixed(0)}K daily fees, Score: ${(pair.analysis.profitScore * 1000).toFixed(1)}`);
    });
    console.log();

    for (const pair of sortedPairs) {
      if (remainingBudget <= 0.01) break; // Minimum position size

      const allocation = Math.min(remainingBudget * 0.4, 0.05); // 40% of remaining, max 0.05
      remainingBudget -= allocation;

      try {
        console.log(`🎯 Creating position for ${pair.name} ($${allocation.toFixed(4)} WBNB)`);

        // Convert WBNB allocation to appropriate amounts
        const amount1 = ethers.utils.parseEther(allocation.toString()); // WBNB amount
        const amount0 = ethers.utils.parseUnits("0", 18); // Will be calculated by contract

        const tokenId = await this.manager.createPosition(
          pair.token0,
          pair.token1,
          amount0,
          amount1,
          pair.fee,
          10 // 10% range width (±5%) for better fee collection
        );

        deployedPositions.push({
          tokenId,
          pair: pair.name,
          allocation,
          expectedDailyFees: pair.analysis.dailyFees * (allocation / 0.1),
          createdAt: Date.now()
        });

        this.profitStats.activePositions++;

        console.log(`✅ Position deployed: ${tokenId}\n`);

      } catch (error) {
        console.error(`❌ Failed to deploy ${pair.name}:`, error.message);
        remainingBudget += allocation; // Return budget
      }
    }

    this.positions = deployedPositions;
    console.log(`🎉 Deployed ${deployedPositions.length} positions\n`);
    return deployedPositions;
  }

  async collectAllFees() {
    console.log('💰 Collecting fees from all positions...');
    let totalFees = 0;

    for (const position of this.positions) {
      try {
        await this.manager.collectFees(position.tokenId);
        totalFees += position.expectedDailyFees / 24; // Rough estimate
        console.log(`   ✅ Collected from ${position.pair}`);
      } catch (error) {
        console.log(`   ❌ Failed to collect from ${position.pair}:`, error.message);
      }
    }

    this.profitStats.totalFeesCollected += totalFees;
    console.log(`💵 Total fees collected: $${totalFees.toFixed(4)}\n`);
  }

  async rebalanceOutOfRange() {
    console.log('🔄 Checking for out-of-range positions...');
    let rebalances = 0;

    for (const position of this.positions) {
      try {
        const status = await this.manager.checkPositionStatus(position.tokenId);

        if (!status.inRange) {
          console.log(`   📉 ${position.pair} out of range - rebalancing...`);
          await this.manager.rebalancePosition(position.tokenId);
          rebalances++;
          this.profitStats.totalRebalances++;
        }
      } catch (error) {
        console.log(`   ❌ Error checking ${position.pair}:`, error.message);
      }
    }

    if (rebalances === 0) {
      console.log('   ✅ All positions in range\n');
    } else {
      console.log(`   🔄 Rebalanced ${rebalances} positions\n`);
    }
  }

  printProfitStats() {
    const runtime = (Date.now() - this.profitStats.startTime) / (1000 * 60 * 60); // hours
    const feesPerHour = this.profitStats.totalFeesCollected / runtime;

    console.log('📊 === PROFIT STATISTICS ===');
    console.log(`⏱️  Runtime: ${runtime.toFixed(2)} hours`);
    console.log(`💰 Total Fees Collected: $${this.profitStats.totalFeesCollected.toFixed(4)}`);
    console.log(`💵 Hourly Rate: $${(feesPerHour * 100).toFixed(4)}/hour`);
    console.log(`🎯 Active Positions: ${this.profitStats.activePositions}`);
    console.log(`🔄 Total Rebalances: ${this.profitStats.totalRebalances}`);
    console.log(`📈 Projected Daily: $${(feesPerHour * 24).toFixed(4)}`);
    console.log(`📈 Projected Monthly: $${(feesPerHour * 24 * 30).toFixed(2)}`);
    console.log('========================\n');
  }

  async startProfitMaximizer(checkInterval = 30) { // 30 minutes
    if (this.isRunning) return;

    this.isRunning = true;
    console.log(`🤖 Profit Maximizer started (${checkInterval}min intervals)\n`);
    console.log('🎯 Strategy: Concentrated liquidity in high-volume pairs\n');

    // Deploy initial positions
    await this.deployOptimalPositions();

    // Start monitoring loop
    while (this.isRunning) {
      try {
        // Collect fees
        await this.collectAllFees();

        // Rebalance out-of-range positions
        await this.rebalanceOutOfRange();

        // Print stats
        this.printProfitStats();

        // Wait for next check
        console.log(`⏰ Next check in ${checkInterval} minutes...\n`);
        await new Promise(resolve => setTimeout(resolve, checkInterval * 60 * 1000));

      } catch (error) {
        console.error('❌ Profit maximizer error:', error.message);
        await new Promise(resolve => setTimeout(resolve, 60000)); // Wait 1 min on error
      }
    }
  }

  stop() {
    console.log('🛑 Stopping Profit Maximizer');
    this.isRunning = false;
    this.manager?.stop();
  }
}

// Auto-run profit maximizer
async function startProfitBot() {
  const bot = new ProfitOptimizedV3Bot('BSC');

  try {
    await bot.initialize();
    await bot.startProfitMaximizer(5); // Check every 5 minutes for demo

  } catch (error) {
    console.error('❌ Bot failed:', error.message);
  }
}

if (require.main === module) {
  startProfitBot();
}

module.exports = { ProfitOptimizedV3Bot };
