#!/usr/bin/env node

require('dotenv').config();
const { ethers } = require('ethers');
const { V3LiquidityManager } = require('./v3_concentrated_bot');

const utils = ethers.utils;
const DEFAULT_TOKEN0 = utils.getAddress('0x55d398326f99059fF775485246999027B3197955');
const DEFAULT_TOKEN1 = utils.getAddress('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
const DEFAULT_POOL = utils.getAddress('0x36696169C63e42cd08ce11f5deeBbCeBae652050');

// Automated position monitor with alerts
class PositionMonitor {
  constructor() {
    this.checkInterval = 1 * 60 * 60 * 1000; // 1 hour in milliseconds
    this.isRunning = false;
    this.manager = null;
    this.tokenDecimalsCache = new Map();
    this.config = {
      token0: this.normalizeAddress(process.env.AUTO_MONITOR_TOKEN0 || DEFAULT_TOKEN0, DEFAULT_TOKEN0, 'AUTO_MONITOR_TOKEN0'),
      token1: this.normalizeAddress(process.env.AUTO_MONITOR_TOKEN1 || DEFAULT_TOKEN1, DEFAULT_TOKEN1, 'AUTO_MONITOR_TOKEN1'),
      pool: this.normalizeAddress(process.env.AUTO_MONITOR_POOL || DEFAULT_POOL, DEFAULT_POOL, 'AUTO_MONITOR_POOL'),
      fee: parseInt(process.env.AUTO_MONITOR_FEE || '3000', 10),
      nearRangeTicks: parseInt(process.env.AUTO_MONITOR_NEAR_RANGE_TICKS || '200', 10),
      feeThresholdUsd: parseFloat(process.env.AUTO_MONITOR_FEE_THRESHOLD_USD || '5'),
      autoRebalanceEnabled: process.env.AUTO_MONITOR_REBALANCE !== 'false',
      autoCollectEnabled: process.env.AUTO_MONITOR_AUTO_COLLECT !== 'false'
    };
  }

  normalizeAddress(value, fallback, label) {
    try {
      return utils.getAddress(value);
    } catch {
      console.warn(`⚠️  Invalid ${label} provided (${value}). Using fallback ${fallback}.`);
      return utils.getAddress(fallback);
    }
  }

  async ensureManager() {
    if (this.manager) return;

    this.manager = new V3LiquidityManager('BSC');
    await this.manager.initialize();
    if (this.manager.setPoolOverride) {
      this.manager.setPoolOverride(
        this.config.token0,
        this.config.token1,
        this.config.fee,
        this.config.pool
      );
    }
    console.log('✅ Auto-monitor manager ready (auto-rebalance & fee collection enabled)');
  }

  async getTokenDecimals(tokenAddress, provider) {
    const lower = tokenAddress.toLowerCase();
    if (this.tokenDecimalsCache.has(lower)) {
      return this.tokenDecimalsCache.get(lower);
    }

    const erc20 = new ethers.Contract(tokenAddress, ["function decimals() view returns (uint8)"], provider);
    const decimals = await erc20.decimals();
    this.tokenDecimalsCache.set(lower, decimals);
    return decimals;
  }

  getTokenUsdPrice(tokenAddress, baseUsdPrice) {
    const lower = tokenAddress.toLowerCase();
    if (lower === this.config.token0.toLowerCase()) {
      return 1; // assume stable (USDT)
    }
    if (lower === this.config.token1.toLowerCase()) {
      return baseUsdPrice;
    }
    return null;
  }

  async checkPositions() {
    console.log(`\n📊 AUTOMATED POSITION CHECK - ${new Date().toLocaleString()}`);
    console.log('=' .repeat(60));

    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    await this.ensureManager();

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
      ],
      provider
    );
    const positionManagerWithSigner = positionManager.connect(wallet);

    try {
      const balance = await positionManager.balanceOf(wallet.address);
      const positionCount = balance.toNumber();

      console.log(`🎯 Positions: ${positionCount}`);

      if (positionCount === 0) {
        console.log('❌ No positions found - run profit_maximizer.js');
        return false;
      }

      // Get current price
      const pool = new ethers.Contract(
        this.config.pool,
        ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
        provider
      );

      const slot0 = await pool.slot0();
      const currentTick = slot0[1];
      const currentPrice = Math.pow(1.0001, currentTick);
      const bnbPriceUsd = currentPrice === 0 ? 0 : 1 / currentPrice;

      console.log(`📊 Price: ${currentPrice.toFixed(6)} (${currentTick} tick)`);

      let needsRebalance = 0;
      let totalFees = 0;
      let successfulRebalances = 0;
      let collectedFeesUsd = 0;

      for (let i = 0; i < positionCount; i++) {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        if (position.liquidity.isZero()) {
          console.log(`🪙 Position ${tokenId.toString()} is closed (zero liquidity). Skipping.`);
          continue;
        }

        const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
        if (!inRange) needsRebalance++;

        const nearRangeTicks = Math.max(this.config.nearRangeTicks, 0);
        if (nearRangeTicks > 0) {
          const distanceLower = currentTick - position.tickLower;
          const distanceUpper = position.tickUpper - currentTick;
          if ((distanceLower >= 0 && distanceLower <= nearRangeTicks) || (distanceUpper >= 0 && distanceUpper <= nearRangeTicks)) {
            console.log(`⚠️  Position ${tokenId.toString()} is within ${nearRangeTicks} ticks of its range boundary.`);
          }
        }

        const token0Decimals = await this.getTokenDecimals(position.token0, provider);
        const token1Decimals = await this.getTokenDecimals(position.token1, provider);

        let owed0 = position.tokensOwed0;
        let owed1 = position.tokensOwed1;

        try {
          const collectParams = {
            tokenId: ethers.BigNumber.from(tokenId.toString()),
            recipient: wallet.address,
            amount0Max: ethers.constants.MaxUint128,
            amount1Max: ethers.constants.MaxUint128
          };
          const simulation = await positionManagerWithSigner.callStatic.collect(collectParams);
          const simAmount0 = simulation.amount0 ?? simulation[0];
          const simAmount1 = simulation.amount1 ?? simulation[1];
          if (simAmount0) owed0 = simAmount0;
          if (simAmount1) owed1 = simAmount1;
        } catch (simError) {
          console.warn(`⚠️  Unable to simulate fee collection for ${tokenId.toString()}: ${simError.message}`);
        }

        const fee0 = parseFloat(utils.formatUnits(owed0, token0Decimals));
        const fee1 = parseFloat(utils.formatUnits(owed1, token1Decimals));
        const price0Usd = this.getTokenUsdPrice(position.token0, bnbPriceUsd) ?? 0;
        const price1Usd = this.getTokenUsdPrice(position.token1, bnbPriceUsd) ?? 0;
        const feesUSD = (fee0 * price0Usd) + (fee1 * price1Usd);
        totalFees += feesUSD;

        if (!inRange && this.config.autoRebalanceEnabled) {
          try {
            console.log(`🔄 Rebalancing position ${tokenId.toString()}...`);
            await this.manager.rebalancePosition(tokenId.toString());
            successfulRebalances++;
          } catch (rebalanceError) {
            console.error(`❌ Rebalance failed for ${tokenId.toString()}:`, rebalanceError.message);
          }
        }

        if (feesUSD >= this.config.feeThresholdUsd && this.config.autoCollectEnabled) {
          try {
            console.log(`💸 Collecting ~$${feesUSD.toFixed(2)} from position ${tokenId.toString()}...`);
            await this.manager.collectFees(tokenId.toString());
            collectedFeesUsd += feesUSD;
          } catch (collectError) {
            console.error(`❌ Fee collection failed for ${tokenId.toString()}:`, collectError.message);
          }
        }
      }

      console.log(`✅ In Range: ${positionCount - needsRebalance}/${positionCount}`);
      console.log(`❌ Needs Rebalance: ${needsRebalance}`);
      console.log(`💰 Fees Available: $${totalFees.toFixed(4)}`);

      // Alerts
      if (successfulRebalances > 0) {
        console.log(`🔧 Automatic rebalances executed: ${successfulRebalances}`);
      } else if (needsRebalance > 0 && !this.config.autoRebalanceEnabled) {
        console.log('\n🚨 ALERT: Positions need rebalancing!');
        console.log('💡 Run: node profit_maximizer.js');
      }

      if (collectedFeesUsd > 0) {
        console.log(`💰 Fees collected this cycle: ~$${collectedFeesUsd.toFixed(2)}`);
      } else if (totalFees > this.config.feeThresholdUsd && !this.config.autoCollectEnabled) {
        console.log('\n💰 ALERT: Significant fees accumulated!');
        console.log('💡 Collect via PancakeSwap V3 interface');
      }

      console.log(`\n⏰ Next check: ${new Date(Date.now() + this.checkInterval).toLocaleString()}`);
      console.log('=' .repeat(60));

      return needsRebalance > 0 || totalFees > this.config.feeThresholdUsd; // Return true if action needed

    } catch (error) {
      console.error('❌ Monitor error:', error.message);
      return false;
    }
  }

  async startAutomatedMonitoring() {
    if (this.isRunning) {
      console.log('📊 Monitor already running');
      return;
    }

    this.isRunning = true;
    console.log('🤖 STARTING AUTOMATED POSITION MONITOR');
    console.log(`⏰ Checking every ${this.checkInterval / (60 * 60 * 1000)} hour\n`);

    while (this.isRunning) {
      try {
        const actionNeeded = await this.checkPositions();

        if (actionNeeded) {
          console.log('🎯 ACTION NEEDED - Check recommendations above\n');
        }

        await new Promise(resolve => setTimeout(resolve, this.checkInterval));

      } catch (error) {
        console.error('❌ Monitoring error:', error.message);
        await new Promise(resolve => setTimeout(resolve, 60000)); // Wait 1 min on error
      }
    }
  }

  stop() {
    console.log('🛑 Stopping automated monitor');
    this.isRunning = false;
  }
}

// Handle command line
if (require.main === module) {
  const monitor = new PositionMonitor();

  // Handle graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down monitor...');
    monitor.stop();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    console.log('\n🛑 Shutting down monitor...');
    monitor.stop();
    process.exit(0);
  });

  monitor.startAutomatedMonitoring().catch(error => {
    console.error('❌ Failed to start monitor:', error.message);
    process.exit(1);
  });
}

module.exports = { PositionMonitor };
