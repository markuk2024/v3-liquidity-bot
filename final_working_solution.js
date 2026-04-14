#!/usr/bin/env node

require('dotenv').config();
const { ethers } = require('ethers');

// FINAL WORKING SOLUTION: Create one V3 position and monitor it
async function createAndMonitorPosition() {
  console.log('🎯 FINAL SOLUTION: ONE V3 POSITION + MONITORING\n');
  console.log('=' .repeat(50));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`👤 Wallet: ${wallet.address}\n`);

  try {
    // Check current token balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    const wbnbAmount = parseFloat(ethers.utils.formatEther(wbnbBal));
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBal, 18));

    console.log('💰 Available tokens:');
    console.log(`   WBNB: ${wbnbAmount.toFixed(6)}`);
    console.log(`   USDT: ${usdtAmount.toFixed(2)}\n`);

    // Get current price
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log('📊 Current market:');
    console.log(`   USDT/WBNB Price: ${currentPrice.toFixed(6)}`);
    console.log(`   Current Tick: ${slot0[1]}\n`);

    // Create position with 90% of available tokens
    const wbnbForPosition = wbnbAmount * 0.9;
    const usdtForPosition = usdtAmount * 0.9;

    console.log('🎯 CREATING FINAL V3 POSITION:');
    console.log(`   Range: ±5% (${(5*2).toFixed(0)}% total)`);
    console.log(`   Fee Tier: 0.05%`);
    console.log(`   WBNB: ${wbnbForPosition.toFixed(6)}`);
    console.log(`   USDT: ${usdtForPosition.toFixed(2)}\n`);

    // Create the position
    const tokenId = await manager.createPosition(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      ethers.utils.parseUnits(usdtForPosition.toString(), 18),
      ethers.utils.parseEther(wbnbForPosition.toString()),
      500, // 0.05% fee tier
      10  // ±5% range
    );

    console.log(`\n🎉 SUCCESS! POSITION CREATED!`);
    console.log(`🏷️  Token ID: ${tokenId}`);
    console.log(`💰 Invested: ${wbnbForPosition.toFixed(6)} WBNB + ${usdtForPosition.toFixed(2)} USDT\n`);

    // Verify position has liquidity
    const status = await manager.checkPositionStatus(tokenId);
    console.log('🔍 VERIFICATION:');
    console.log(`   Liquidity: ${status.liquidity}`);
    console.log(`   In Range: ${status.inRange ? '✅ YES' : '❌ NO'}`);
    console.log(`   Current Tick: ${status.currentTick}`);
    console.log(`   Range: ${status.rangeLower} - ${status.rangeUpper}\n`);

    if (parseFloat(status.liquidity) > 0) {
      console.log('✅ POSITION SUCCESSFULLY CREATED WITH LIQUIDITY!');
      console.log('\n🚀 STARTING AUTOMATED MONITORING...');

      // Start monitoring this position
      const monitor = new SimpleMonitor();
      await monitor.startMonitoring();
    } else {
      console.log('❌ POSITION CREATED BUT NO LIQUIDITY - CHECK TRANSACTION');
      console.log('💡 Try running again or check PancakeSwap for the position');
    }

  } catch (error) {
    console.error('❌ Failed:', error.message);
    console.log('\n💡 Try running again or check if tokens are properly approved');
  }
}

// Simple monitor class (inline)
class SimpleMonitor {
  constructor() {
    this.checkInterval = 1 * 60 * 60 * 1000; // 1 hour
    this.isRunning = false;
  }

  async checkPosition() {
    console.log(`\n📊 POSITION CHECK - ${new Date().toLocaleString()}`);
    console.log('=' .repeat(50));

    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
      ],
      provider
    );

    try {
      const balance = await positionManager.balanceOf(wallet.address);
      const positionCount = balance.toNumber();

      if (positionCount === 0) {
        console.log('❌ No positions found');
        return false;
      }

      // Get current price
      const pool = new ethers.Contract(
        "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
        ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
        provider
      );
      const slot0 = await pool.slot0();
      const currentTick = slot0[1];
      const currentPrice = Math.pow(1.0001, currentTick);

      console.log(`📊 Price: ${currentPrice.toFixed(6)} (${currentTick} tick)`);

      let activePositions = 0;
      let inRange = 0;
      let outOfRange = 0;
      let totalFees = 0;

      for (let i = 0; i < positionCount; i++) {
        try {
          const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
          const position = await positionManager.positions(tokenId);

          // Only count positions with liquidity
          if (position.liquidity.eq(0)) continue;

          activePositions++;
          const isInRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
          if (isInRange) inRange++;
          else outOfRange++;

          // Calculate fees
          const fee0 = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
          const fee1 = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
          const feesUSD = fee1 * 300;
          totalFees += feesUSD;

          console.log(`🏷️  Position ${tokenId.toString().slice(-6)}: ${isInRange ? '✅ IN RANGE' : '❌ OUT OF RANGE'} ($${feesUSD.toFixed(4)} fees)`);

        } catch (error) {
          console.log(`   ❌ Error checking position ${i}`);
        }
      }

      console.log(`\n📈 SUMMARY:`);
      console.log(`   Active Positions: ${activePositions}`);
      console.log(`   ✅ In Range: ${inRange}`);
      console.log(`   ❌ Out of Range: ${outOfRange}`);
      console.log(`   💰 Fees Available: $${totalFees.toFixed(4)}`);

      if (outOfRange > 0) {
        console.log('\n🎯 ACTION NEEDED:');
        console.log('   🔄 Run: node profit_maximizer.js (auto-rebalance)');
      }

      console.log(`⏰ Next check: ${new Date(Date.now() + this.checkInterval).toLocaleString()}`);
      console.log('=' .repeat(50));

      return outOfRange > 0 || totalFees > 0.01;

    } catch (error) {
      console.error('❌ Monitor error:', error.message);
      return false;
    }
  }

  async startMonitoring() {
    if (this.isRunning) {
      console.log('📊 Monitor already running');
      return;
    }

    this.isRunning = true;
    console.log('🤖 STARTING MONITOR (1 hour checks)');
    console.log('🎯 Monitors your ONE active V3 position\n');

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.log('\n🛑 Shutting down monitor...');
      this.isRunning = false;
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      console.log('\n🛑 Shutting down monitor...');
      this.isRunning = false;
      process.exit(0);
    });

    while (this.isRunning) {
      try {
        const actionNeeded = await this.checkPosition();

        if (actionNeeded) {
          console.log('🎯 ACTION NEEDED - Check recommendations above\n');
        }

        await new Promise(resolve => setTimeout(resolve, this.checkInterval));

      } catch (error) {
        console.error('❌ Monitoring error:', error.message);
        await new Promise(resolve => setTimeout(resolve, 60000));
      }
    }
  }
}

if (require.main === module) {
  createAndMonitorPosition();
}

module.exports = { createAndMonitorPosition };
