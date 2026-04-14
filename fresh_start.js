#!/usr/bin/env node

require('dotenv').config();
const { ethers } = require('ethers');

const utils = ethers.utils;
const DEFAULT_USDT = utils.getAddress('0x55d398326f99059fF775485246999027B3197955');
const DEFAULT_WBNB = utils.getAddress('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
const DEFAULT_POOL = utils.getAddress('0x36696169C63e42cd08ce11f5deeBbCeBae652050');
const BPS_DENOMINATOR = 10000; // 1 = 0.01%

function parseAmountSafe(raw, decimals) {
  const normalized = String(raw).trim();
  if (normalized.length === 0) {
    throw new Error('Amount string is empty');
  }
  const [whole, fractional = ''] = normalized.split('.');
  const truncatedFraction = fractional.slice(0, decimals);
  const safeString = truncatedFraction.length > 0 ? `${whole}.${truncatedFraction}` : whole;
  return utils.parseUnits(safeString, decimals);
}

// Fresh start - create new V3 positions and monitor them
async function freshStart() {
  console.log('🆕 FRESH START - New V3 Concentrated Positions\n');
  console.log('=' .repeat(50));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`👤 Wallet: ${wallet.address}`);

  try {
    // Configurable mint settings
    const token0Env = process.env.FRESH_START_TOKEN0 || DEFAULT_USDT;
    const token1Env = process.env.FRESH_START_TOKEN1 || DEFAULT_WBNB;
    const poolEnv = process.env.FRESH_START_POOL || DEFAULT_POOL;
    const feeTier = parseInt(process.env.FRESH_START_FEE || '3000', 10);
    const lowerPercentRaw = process.env.FRESH_START_RANGE_LOWER_PERCENT;
    const upperPercentRaw = process.env.FRESH_START_RANGE_UPPER_PERCENT;
    const rangeWidth = lowerPercentRaw || upperPercentRaw
      ? null
      : parseFloat(process.env.FRESH_START_RANGE_WIDTH || '10');
    const spendPercent = Math.min(Math.max(parseFloat(process.env.FRESH_START_SPEND_PERCENT || '10'), 0), 100) / 100;
    const minToken0Raw = process.env.FRESH_START_MIN_TOKEN0 || '10';
    const minToken1Raw = process.env.FRESH_START_MIN_TOKEN1 || '0.005';
    const desiredToken0Raw = process.env.FRESH_START_TOKEN0_AMOUNT || null;
    const desiredToken1Raw = process.env.FRESH_START_TOKEN1_AMOUNT || null;

    const token0 = utils.getAddress(token0Env);
    const token1 = utils.getAddress(token1Env);
    const poolAddress = utils.getAddress(poolEnv);

    const token0Contract = new ethers.Contract(token0, ["function balanceOf(address) view returns (uint256)", "function decimals() view returns (uint8)"], provider);
    const token1Contract = new ethers.Contract(token1, ["function balanceOf(address) view returns (uint256)", "function decimals() view returns (uint8)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      token1Contract.balanceOf(wallet.address),
      token0Contract.balanceOf(wallet.address)
    ]);

    const token0Decimals = await token0Contract.decimals();
    const token1Decimals = await token1Contract.decimals();

    const minToken0 = utils.parseUnits(minToken0Raw, token0Decimals);
    const minToken1 = utils.parseUnits(minToken1Raw, token1Decimals);

    const token0Amount = parseFloat(utils.formatUnits(usdtBal, token0Decimals));
    const token1Amount = parseFloat(utils.formatUnits(wbnbBal, token1Decimals));

    console.log(`💰 Available tokens:`);
    console.log(`   Token0 (${token0}): ${token0Amount.toFixed(6)}`);
    console.log(`   Token1 (${token1}): ${token1Amount.toFixed(6)}\n`);

    const percentBps = Math.round(spendPercent * BPS_DENOMINATOR);

    // Use configurable percentage for mint
    let desiredToken0 = desiredToken0Raw
      ? parseAmountSafe(desiredToken0Raw, token0Decimals)
      : usdtBal.mul(percentBps).div(BPS_DENOMINATOR);
    let desiredToken1 = desiredToken1Raw
      ? parseAmountSafe(desiredToken1Raw, token1Decimals)
      : wbnbBal.mul(percentBps).div(BPS_DENOMINATOR);

    if (percentBps === 0 && !desiredToken0Raw && !desiredToken1Raw) {
      console.log('⚠️  Spend percent set to 0%; nothing to mint. Adjust FRESH_START_SPEND_PERCENT or specify explicit token amounts.');
      return;
    }

    // Clamp to available balances
    if (desiredToken0.gt(usdtBal)) {
      console.log('⚠️  Desired token0 amount exceeds balance. Using full available balance instead.');
      desiredToken0 = usdtBal;
    }
    if (desiredToken1.gt(wbnbBal)) {
      console.log('⚠️  Desired token1 amount exceeds balance. Using full available balance instead.');
      desiredToken1 = wbnbBal;
    }

    if (desiredToken0.lt(minToken0) || desiredToken1.lt(minToken1)) {
      console.log('❌ Insufficient tokens for new position');
      console.log(`💡 Need at least ${utils.formatUnits(minToken0, token0Decimals)} token0 and ${utils.formatUnits(minToken1, token1Decimals)} token1`);
      return;
    }

    // Import V3 manager
    const { V3LiquidityManager } = require('./v3_concentrated_bot');
    const manager = new V3LiquidityManager('BSC');
    await manager.initialize();

    if (manager.setPoolOverride) {
      manager.setPoolOverride(token0, token1, feeTier, poolAddress);
    }

    const formattedToken0 = utils.formatUnits(desiredToken0, token0Decimals);
    const formattedToken1 = utils.formatUnits(desiredToken1, token1Decimals);

    const fallbackCandidates = lowerPercentRaw || upperPercentRaw
      ? [{ lowerPercent: Number(lowerPercentRaw || '5'), upperPercent: Number(upperPercentRaw || '5') }]
      : [rangeWidth, 10, 20, 5];
    const fallbackWidths = [];
    for (const candidate of fallbackCandidates) {
      if (typeof candidate === 'object') {
        if (!fallbackWidths.find(item => typeof item === 'object')) {
          fallbackWidths.push(candidate);
        }
        continue;
      }

      const width = Number(candidate);
      if (!width || width <= 0) continue;
      if (!fallbackWidths.includes(width)) {
        fallbackWidths.push(width);
      }
    }

    let mintedTokenId = null;
    let usedRangeWidth = null;
    let usedRangeConfig = null;
    let lastError = null;

    for (const width of fallbackWidths) {
      console.log('🎯 Attempting to create FRESH V3 position:');
      console.log(`   Pool: ${poolAddress}`);
      console.log(`   Using: ${formattedToken0} token0 + ${formattedToken1} token1`);

      let rangeDescription;
      let rangeParam = width;
      if (typeof width === 'object') {
        rangeDescription = `-${width.lowerPercent}% / +${width.upperPercent}%`;
        rangeParam = width;
      } else {
        rangeDescription = `±${width / 2}% (total ${width}%)`;
      }

      console.log(`   Range: ${rangeDescription}`);
      console.log(`   Fee tier: ${feeTier / 10000}%\n`);

      try {
        const tokenId = await manager.createPosition(
          token0,
          token1,
          desiredToken0,
          desiredToken1,
          feeTier,
          rangeParam
        );
        mintedTokenId = tokenId;
        usedRangeWidth = typeof width === 'object' ? null : width;
        usedRangeConfig = typeof width === 'object' ? width : null;
        break;
      } catch (error) {
        lastError = error;
        const message = error?.message || 'Unknown error';
        if (message.includes('Mint simulation failed') && width !== fallbackWidths[fallbackWidths.length - 1]) {
          console.log(`⚠️  Mint simulation failed at ${width}% width (${message}). Trying a narrower range...\n`);
          continue;
        }
        throw error;
      }
    }

    if (!mintedTokenId) {
      throw lastError || new Error('Unable to create position with provided configuration');
    }

    console.log(`\n🎉 SUCCESS! Fresh V3 position created!`);
    console.log(`🏷️  Token ID: ${mintedTokenId}`);
    if (usedRangeConfig) {
      console.log(`📊 Range: -${usedRangeConfig.lowerPercent}% / +${usedRangeConfig.upperPercent}% concentrated liquidity`);
    } else {
      console.log(`📊 Range: ±${usedRangeWidth / 2}% concentrated liquidity`);
    }
    console.log(`🎯 Strategy: Auto-rebalance with ±2% shift when needed\n`);

    // Start monitoring this position
    console.log('🤖 STARTING AUTOMATED MONITOR (1 hour checks)...\n');

    // Ensure monitor picks up latest configuration if values differ from defaults
    process.env.AUTO_MONITOR_TOKEN0 = token0;
    process.env.AUTO_MONITOR_TOKEN1 = token1;
    process.env.AUTO_MONITOR_POOL = poolAddress;
    process.env.AUTO_MONITOR_FEE = feeTier.toString();
    if (usedRangeWidth !== null && usedRangeWidth !== undefined) {
      process.env.AUTO_MONITOR_RANGE_WIDTH = usedRangeWidth.toString();
    } else if (usedRangeConfig) {
      process.env.AUTO_MONITOR_RANGE_WIDTH = `${usedRangeConfig.lowerPercent}:${usedRangeConfig.upperPercent}`;
    }
    process.env.AUTO_MONITOR_NEAR_RANGE_TICKS = process.env.AUTO_MONITOR_NEAR_RANGE_TICKS || '200';
    process.env.AUTO_MONITOR_FEE_THRESHOLD_USD = process.env.AUTO_MONITOR_FEE_THRESHOLD_USD || '5';

    if (process.env.FRESH_START_AUTO_REBALANCE) {
      process.env.AUTO_MONITOR_REBALANCE = process.env.FRESH_START_AUTO_REBALANCE;
    }
    if (process.env.FRESH_START_AUTO_COLLECT) {
      process.env.AUTO_MONITOR_AUTO_COLLECT = process.env.FRESH_START_AUTO_COLLECT;
    }

    const { PositionMonitor } = require('./auto_monitor');
    const monitor = new PositionMonitor();

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.log('\n🛑 Shutting down fresh start...');
      monitor.stop();
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      console.log('\n🛑 Shutting down fresh start...');
      monitor.stop();
      process.exit(0);
    });

    await monitor.startAutomatedMonitoring();

  } catch (error) {
    console.error('❌ Fresh start failed:', error.message);
  }
}

if (require.main === module) {
  freshStart();
}

module.exports = { freshStart };
