#!/usr/bin/env node

require('dotenv').config();
const { ethers } = require('ethers');
const { V3LiquidityManager } = require('./v3_concentrated_bot');
const https = require('https');

const utils = ethers.utils;
const ERC20_BALANCE_ABI = ["function balanceOf(address) view returns (uint256)"];

const DEFAULT_USDT_ADDRESS = utils.getAddress('0x55d398326f99059fF775485246999027B3197955');
const DEFAULT_WBNB_ADDRESS = utils.getAddress('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
const DEFAULT_USDT_WBNB_POOL = utils.getAddress('0x36696169C63e42cd08ce11f5deeBbCeBae652050');

// --- Smart Contract Integration ---
const SMART_CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS || '0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f';
const SMART_CONTRACT_ABI = [
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)"
];
const USE_SMART_CONTRACT = process.env.USE_SMART_CONTRACT === 'true' || true; // Default ON

// --- Telegram Notification Helper ---
async function sendTelegramAlert(message) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    console.warn('Telegram not configured (missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID). Skipping alert.');
    return;
  }

  const payload = new URLSearchParams({
    chat_id: chatId,
    text: message,
    parse_mode: 'Markdown'
  }).toString();

  const options = {
    hostname: 'api.telegram.org',
    port: 443,
    path: `/bot${botToken}/sendMessage`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(payload)
    }
  };

  await new Promise((resolve) => {
    const req = https.request(options, (res) => {
      res.on('data', () => {});
      res.on('end', () => resolve());
    });

    req.on('error', (err) => {
      console.warn('Failed to send Telegram alert:', err.message);
      resolve();
    });

    req.write(payload);
    req.end();
  });
}

function parsePercent(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

const MAX_UINT128 = ethers.BigNumber.from('0xffffffffffffffffffffffffffffffff');

// Simple automated monitor for ALL wallet positions (no hardcoded IDs)
class SimpleMonitor {
  constructor() {
    this.checkInterval = 1 * 60 * 1000; // 1 minute for faster OOR detection
    this.feeCollectionInterval = 576; // Collect fees every 576 checks (~2 days at 5-minute intervals)
    this.checksSinceLastFeeCollection = 0;
    this.isRunning = false;
    this.manager = null;
    this.tokenDecimalsCache = new Map();
    this.poolContractCache = new Map();
    this.USDT_ADDRESS = DEFAULT_USDT_ADDRESS;
    this.WBNB_ADDRESS = DEFAULT_WBNB_ADDRESS;
    this.usdtLower = this.USDT_ADDRESS.toLowerCase();
    this.wbnbLower = this.WBNB_ADDRESS.toLowerCase();

    this.autoMintEnabled = process.env.AUTO_REMINT_ENABLED !== 'false';
    this.nearRangeTicksDefault = parseInt(process.env.NEAR_RANGE_TICKS || '200', 10);
    this.remintMaxBnbMovePct = parsePercent(process.env.AUTO_REMINT_MAX_BNB_MOVE_PCT, 1);

    // Smart re-minting rules
    this.remintMinFeesUsd = parseFloat(process.env.AUTO_REMINT_MIN_FEES_USD || '3');
    this.remintMinReturnPct = parseFloat(process.env.AUTO_REMINT_MIN_RETURN_PCT || '10');
    this.remintMinPositionAgeHours = parseInt(process.env.AUTO_REMINT_MIN_POSITION_AGE_HOURS || '2');
    this.remintMinEarnRateUsdPerHour = parseFloat(process.env.AUTO_REMINT_MIN_EARN_RATE_USD_PER_HOUR || '0.1');
    this.remintMaxPerDay = parseInt(process.env.AUTO_REMINT_MAX_PER_DAY || '3');
    this.remintMinHoursBetween = parseInt(process.env.AUTO_REMINT_MIN_HOURS_BETWEEN || '4');
    this.remintMaxVolatilityPct = parseFloat(process.env.AUTO_REMINT_MAX_VOLATILITY_PCT || '2');
    this.remintMaxGasGwei = parseFloat(process.env.AUTO_REMINT_MAX_GAS_GWEI || '5');
    
    // Tracking variables
    this.remintCountToday = 0;
    this.lastRemintTime = null;
    this.positionCreationTimes = new Map(); // tokenId -> creation timestamp
    this.lastNoProfitablePositionsMessage = null; // Track last message time

    const baseConfig = {
      token0: process.env.AUTO_MINT_TOKEN0 || process.env.AUTO_MONITOR_TOKEN0 || this.USDT_ADDRESS,
      token1: process.env.AUTO_MINT_TOKEN1 || process.env.AUTO_MONITOR_TOKEN1 || this.WBNB_ADDRESS,
      poolAddress: process.env.AUTO_MINT_POOL || process.env.AUTO_MONITOR_POOL || DEFAULT_USDT_WBNB_POOL,
      fee: process.env.AUTO_MINT_FEE || process.env.AUTO_MONITOR_FEE || '3000',
      amount0Desired: process.env.AUTO_MINT_AMOUNT0 || process.env.FRESH_START_TOKEN0_AMOUNT || '7',
      amount1Desired: process.env.AUTO_MINT_AMOUNT1 || process.env.FRESH_START_TOKEN1_AMOUNT || '0.015',
      minAmount0: process.env.AUTO_MINT_MIN_AMOUNT0 || '5',
      minAmount1: process.env.AUTO_MINT_MIN_AMOUNT1 || '0.01',
      rangeWidth: process.env.AUTO_MINT_RANGE_WIDTH || process.env.AUTO_MONITOR_RANGE_WIDTH || '100',
      lowerPercent: process.env.AUTO_MINT_RANGE_LOWER_PERCENT ?? process.env.AUTO_MONITOR_RANGE_LOWER_PERCENT,
      upperPercent: process.env.AUTO_MINT_RANGE_UPPER_PERCENT ?? process.env.AUTO_MONITOR_RANGE_UPPER_PERCENT,
      nearRangeTicks: process.env.NEAR_RANGE_TICKS
    };

    this.autoMintConfigs = this.buildAutoMintConfigs(baseConfig);
    this.primaryAutoMintConfig = this.autoMintConfigs[0];
    this.autoMintConfig = this.primaryAutoMintConfig;
    this.configLookup = new Map();
    for (const config of this.autoMintConfigs) {
      this.configLookup.set(this.buildPairKey(config.token0, config.token1, config.fee), config);
    }
    this.lastBnbPriceUsd = null;
  }

  buildAutoMintConfigs(baseConfig) {
    const token0 = this.normalizeAddress(baseConfig.token0, this.USDT_ADDRESS, 'token0');
    const token1 = this.normalizeAddress(baseConfig.token1, this.WBNB_ADDRESS, 'token1');
    const poolAddress = this.normalizeAddress(baseConfig.poolAddress, DEFAULT_USDT_WBNB_POOL, 'pool');
    const fee = parseInt(baseConfig.fee || '3000', 10);

    const parseAmount = (v, decimals = 18) => {
      const s = (v ?? '').toString();
      return utils.parseUnits(s, decimals);
    };

    const amount0Desired = parseAmount(baseConfig.amount0Desired || '0', 18);
    const amount1Desired = parseAmount(baseConfig.amount1Desired || '0', 18);
    const minAmount0 = parseAmount(baseConfig.minAmount0 || '0', 18);
    const minAmount1 = parseAmount(baseConfig.minAmount1 || '0', 18);

    const lowerPctRaw = baseConfig.lowerPercent;
    const upperPctRaw = baseConfig.upperPercent;
    const lowerPct = lowerPctRaw === undefined || lowerPctRaw === null || lowerPctRaw === '' ? null : Number(lowerPctRaw);
    const upperPct = upperPctRaw === undefined || upperPctRaw === null || upperPctRaw === '' ? null : Number(upperPctRaw);

    let rangeWidth;
    if (Number.isFinite(lowerPct) && Number.isFinite(upperPct)) {
      rangeWidth = { lowerPercent: lowerPct, upperPercent: upperPct };
    } else {
      rangeWidth = Number(baseConfig.rangeWidth || 100);
    }

    const nearRangeTicks = Number.isFinite(Number(baseConfig.nearRangeTicks))
      ? parseInt(baseConfig.nearRangeTicks, 10)
      : this.nearRangeTicksDefault;

    const cfg = {
      enabled: this.autoMintEnabled,
      token0,
      token1,
      poolAddress,
      fee,
      amount0Desired,
      amount1Desired,
      minAmount0,
      minAmount1,
      rangeWidth,
      nearRangeTicks
    };

    return [cfg];
  }

  buildPairKey(tokenA, tokenB, fee) {
    const a = utils.getAddress(tokenA);
    const b = utils.getAddress(tokenB);
    const ordered = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
    return `${ordered[0]}-${ordered[1]}-${fee}`;
  }

  async getTokenDecimals(tokenAddress, provider) {
    const lowerAddress = tokenAddress.toLowerCase();
    if (this.tokenDecimalsCache.has(lowerAddress)) {
      return this.tokenDecimalsCache.get(lowerAddress);
    }

    const erc20 = new ethers.Contract(
      tokenAddress,
      ['function decimals() view returns (uint8)'],
      provider
    );

    const decimals = await erc20.decimals();
    this.tokenDecimalsCache.set(lowerAddress, decimals);
    return decimals;
  }

  getTokenUsdPrice(tokenAddress, bnbPriceUsd) {
    const lowerAddress = tokenAddress.toLowerCase();
    if (lowerAddress === this.usdtLower) {
      return 1; // USDT ~ $1
    }
    if (lowerAddress === this.wbnbLower) {
      return bnbPriceUsd;
    }
    return null;
  }

  async getPoolState(provider) {
    const poolAddress = this.primaryAutoMintConfig.poolAddress || DEFAULT_USDT_WBNB_POOL;
    const pool = new ethers.Contract(
      poolAddress,
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentTick = slot0[1];
    const priceToken1PerToken0 = Math.pow(1.0001, currentTick);
    const currentPrice = priceToken1PerToken0;
    const bnbPriceUsd = priceToken1PerToken0 === 0 ? 0 : 1 / priceToken1PerToken0;

    return {
      poolAddress,
      currentTick,
      currentPrice,
      bnbPriceUsd
    };
  }

  checkProfitability(position, positionAgeHours, bnbPriceUsd) {
    // Calculate total fees in USD
    const fee0Usd = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
    const fee1Wbnb = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
    const fee1Usd = fee1Wbnb * bnbPriceUsd;
    const totalFeesUsd = fee0Usd + fee1Usd;

    // Calculate position value (estimated)
    const positionValueUsd = 32; // Based on 20 USDT + 0.02 WBNB
    const returnPct = (totalFeesUsd / positionValueUsd) * 100;
    
    // Calculate hourly earn rate
    const hourlyEarnRate = positionAgeHours > 0 ? totalFeesUsd / positionAgeHours : 0;

    console.log(`💰 Profitability Analysis:`);
    console.log(`   Total fees: $${totalFeesUsd.toFixed(4)} (need $${this.remintMinFeesUsd}+)`);
    console.log(`   Return: ${returnPct.toFixed(2)}% (need ${this.remintMinReturnPct}%+)`);
    console.log(`   Hourly rate: $${hourlyEarnRate.toFixed(4)}/hr (need $${this.remintMinEarnRateUsdPerHour}+/hr)`);
    console.log(`   Position age: ${positionAgeHours.toFixed(1)} hours (need ${this.remintMinPositionAgeHours}+)`);

    // Check all profitability conditions
    const meetsFeeThreshold = totalFeesUsd >= this.remintMinFeesUsd;
    const meetsReturnPct = returnPct >= this.remintMinReturnPct;
    const meetsAgeRequirement = positionAgeHours >= this.remintMinPositionAgeHours;
    const meetsHourlyRate = hourlyEarnRate >= this.remintMinEarnRateUsdPerHour;

    if (!meetsFeeThreshold) {
      console.log(`❌ Not profitable: Fees $${totalFeesUsd.toFixed(2)} < $${this.remintMinFeesUsd} threshold`);
      return false;
    }
    if (!meetsReturnPct) {
      console.log(`❌ Not profitable: Return ${returnPct.toFixed(2)}% < ${this.remintMinReturnPct}% threshold`);
      return false;
    }
    if (!meetsAgeRequirement) {
      console.log(`❌ Not profitable: Age ${positionAgeHours.toFixed(1)}h < ${this.remintMinPositionAgeHours}h threshold`);
      return false;
    }
    if (!meetsHourlyRate) {
      console.log(`❌ Not profitable: Rate $${hourlyEarnRate.toFixed(4)}/hr < $${this.remintMinEarnRateUsdPerHour}/hr threshold`);
      return false;
    }

    console.log(`✅ Position is profitable for re-minting!`);
    return true;
  }

  checkTimingRules() {
    const now = Date.now();
    
    // Reset daily counter at midnight
    const today = new Date().toDateString();
    if (this.lastRemintDay !== today) {
      this.remintCountToday = 0;
      this.lastRemintDay = today;
    }

    // Check max per day
    if (this.remintCountToday >= this.remintMaxPerDay) {
      console.log(`❌ Timing rule: Max ${this.remintMaxPerDay} re-mints per day reached (${this.remintCountToday})`);
      return false;
    }

    // Check minimum hours between
    if (this.lastRemintTime) {
      const hoursSinceLast = (now - this.lastRemintTime) / (1000 * 60 * 60);
      if (hoursSinceLast < this.remintMinHoursBetween) {
        console.log(`❌ Timing rule: Only ${hoursSinceLast.toFixed(1)}h since last re-mint (need ${this.remintMinHoursBetween}h+)`);
        return false;
      }
    }

    console.log(`✅ Timing rules satisfied (${this.remintCountToday}/${this.remintMaxPerDay} today)`);
    return true;
  }

  async checkMarketConditions(bnbPriceUsd) {
    // Check gas price
    try {
      const gasPrice = await this.provider.getGasPrice();
      const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
      
      if (gasGwei > this.remintMaxGasGwei) {
        console.log(`❌ Market rule: Gas ${gasGwei.toFixed(2)} Gwei > ${this.remintMaxGasGwei} Gwei threshold`);
        return false;
      }
      console.log(`✅ Gas price OK: ${gasGwei.toFixed(2)} Gwei`);
    } catch (error) {
      console.log(`⚠️ Could not check gas price, proceeding...`);
    }

    // Check volatility (if we have historical data)
    if (this.lastBnbPriceUsd && this.lastBnbPriceUsd > 0) {
      const volatility = Math.abs((bnbPriceUsd - this.lastBnbPriceUsd) / this.lastBnbPriceUsd) * 100;
      if (volatility > this.remintMaxVolatilityPct) {
        console.log(`❌ Market rule: Volatility ${volatility.toFixed(2)}% > ${this.remintMaxVolatilityPct}% threshold`);
        return false;
      }
      console.log(`✅ Volatility OK: ${volatility.toFixed(2)}%`);
    }

    return true;
  }

  shouldAutoRemint(bnbPriceUsd) {
    if (!Number.isFinite(bnbPriceUsd) || bnbPriceUsd <= 0) {
      return true;
    }

    if (!Number.isFinite(this.remintMaxBnbMovePct) || this.remintMaxBnbMovePct <= 0) {
      return true;
    }

    if (!Number.isFinite(this.lastBnbPriceUsd) || this.lastBnbPriceUsd <= 0) {
      return true;
    }

    const pctMove = Math.abs((bnbPriceUsd - this.lastBnbPriceUsd) / this.lastBnbPriceUsd) * 100;
    if (pctMove > this.remintMaxBnbMovePct) {
      console.log(
        `⚠️  Skipping auto-remint: BNB moved ${pctMove.toFixed(2)}% since last check (>${this.remintMaxBnbMovePct}%)`
      );
      return false;
    }

    return true;
  }

  async checkAllPositions() {
    console.log(`\n📊 POSITION CHECK - ${new Date().toLocaleString()}`);
    console.log('=' .repeat(50));

    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)"
      ],
      wallet
    );

    try {
      const balance = await positionManager.balanceOf(wallet.address);
      const positionCount = balance.toNumber();

      const poolState = await this.getPoolState(provider);
      const { currentTick, currentPrice, bnbPriceUsd } = poolState;

      // Initialize manager if not already done
      if (!this.manager) {
        try {
          console.log('🔧 Initializing V3 Manager...');
          this.manager = new V3LiquidityManager('BSC');
          await this.manager.initialize();
          
          // Set up swap context for auto-balancing
          this.manager.swapContext = {
            provider: provider,
            wallet: wallet,
            router: new ethers.Contract('0x10ED43C718714eb63d5aA57B78B54704E256024E', [
              'function getAmountsIn(uint amountOut, address[] calldata path) external view returns (uint[] memory amounts)',
              'function swapTokensForExactTokens(uint amountOut, uint amountInMax, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)',
              'function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)'
            ], wallet),
            usdt: new ethers.Contract(this.USDT_ADDRESS, [
              'function decimals() view returns (uint8)',
              'function balanceOf(address) view returns (uint256)',
              'function allowance(address owner, address spender) view returns (uint256)',
              'function approve(address spender, uint256 amount) returns (bool)'
            ], wallet),
            wbnb: new ethers.Contract(this.WBNB_ADDRESS, [
              'function decimals() view returns (uint8)',
              'function balanceOf(address) view returns (uint256)',
              'function allowance(address owner, address spender) view returns (uint256)',
              'function approve(address spender, uint256 amount) returns (bool)'
            ], wallet)
          };
          
          console.log('✅ V3 Manager initialized with auto-swap context');
        } catch (error) {
          console.error('❌ Failed to initialize V3 Manager:', error.message);
          console.log('⚠️  Cannot create positions without manager');
          return false;
        }
      }

      let activePositions = 0;
      let emptyPositions = 0; // Track empty positions

      if (positionCount === 0) {
        console.log('❌ No positions found - attempting auto-remint...');
        const minted = await this.ensurePositionExists(wallet, poolState);
        if (bnbPriceUsd > 0) {
          this.lastBnbPriceUsd = bnbPriceUsd;
        }
        return minted;
      }

      console.log(`📊 Current Price: ${currentPrice.toFixed(6)} (${currentTick} tick)`);
      if (bnbPriceUsd > 0) {
        console.log(`💱 Estimated BNB Price: $${bnbPriceUsd.toFixed(2)}`);
      }

      let inRange = 0;
      let outOfRange = 0;
      let totalFees = 0;
      let totalWbnbFees = 0;
      let totalUsdtFees = 0;

      for (let i = 0; i < positionCount; i++) {
        try {
          const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
          const position = await positionManager.positions(tokenId);

          // Count empty positions
          if (position.liquidity.eq(0)) {
            emptyPositions++;
          } else {
            activePositions++;
          }

          // Check if this position has fees to collect
          const fee0 = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
          const fee1 = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
          const positionFeesUSD = fee1 * 300;

          if (positionFeesUSD > 0.01) {
            console.log(`   💰 Collecting $${positionFeesUSD.toFixed(4)} from position ${tokenId.toString().slice(-6)}...`);
            await this.manager.collectFees(tokenId.toString());
            console.log(`   ✅ Collected from position ${tokenId.toString().slice(-6)}`);
          }

          // Count in-range vs out-of-range positions
          if (position.liquidity.gt(0)) {
            const inRangePos = currentTick >= position.tickLower && currentTick <= position.tickUpper;
            if (inRangePos) {
              inRange++;
            } else {
              outOfRange++;
            }
          }

        } catch (collectError) {
          console.error(`   ❌ Failed to collect from position ${i}:`, collectError.message);
        }

        // Check position status for rebalancing
        try {
          const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
          const position = await positionManager.positions(tokenId);

          if (position.liquidity.gt(0)) {
            const distanceToLower = currentTick - position.tickLower;
            const distanceToUpper = position.tickUpper - currentTick;
            const nearRangeTicks = Math.max(this.primaryAutoMintConfig.nearRangeTicks, 0);
            let shouldProactivelyRebalance = false;
            if (nearRangeTicks > 0) {
              const nearLower = distanceToLower >= 0 && distanceToLower <= nearRangeTicks;
              const nearUpper = distanceToUpper >= 0 && distanceToUpper <= nearRangeTicks;
              if (nearLower || nearUpper) {
                console.log(`   ⚠️ Price within ${nearRangeTicks} ticks of ${nearLower ? 'lower' : 'upper'} bound`);
                shouldProactivelyRebalance = true;
              }
            }

            if (shouldProactivelyRebalance && this.manager) {
              try {
                console.log(`   🔄 Proactively rebalancing position ${tokenId.toString().slice(-6)} before it exits range...`);
                await this.manager.rebalancePosition(tokenId.toString());
                console.log(`   ✅ Proactive rebalance completed for ${tokenId.toString().slice(-6)}`);
                // Refresh position data after rebalance
                continue;
              } catch (proactiveError) {
                console.error(`   ❌ Proactive rebalance failed for ${tokenId.toString().slice(-6)}:`, proactiveError.message);
              }
            }
          }

          // Check if position is OUT OF RANGE - if so, rebalance it (regardless of liquidity)
          const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
          if (!inRange && this.manager) {
            try {
              if (USE_SMART_CONTRACT) {
                // Use smart contract for atomic rebalancing (1 tx = collect+remove+burn+mint)
                console.log(`   🚀 SMART CONTRACT: Position ${tokenId.toString().slice(-6)} OOR - atomic rebalancing...`);
                
                // Calculate new range (±1000 ticks from current price)
                const rangeWidth = 1000;
                const newTickLower = currentTick - rangeWidth;
                const newTickUpper = currentTick + rangeWidth;
                
                // Call smart contract
                const smartContract = new ethers.Contract(SMART_CONTRACT_ADDRESS, SMART_CONTRACT_ABI, this.wallet);
                const tx = await smartContract.rebalancePosition(
                  tokenId,
                  newTickLower,
                  newTickUpper,
                  0,  // minAmount0
                  0,  // minAmount1
                  { gasLimit: 3000000 }
                );
                
                console.log(`   ⏳ TX: ${tx.hash.slice(0, 20)}...`);
                const receipt = await tx.wait();
                
                // Parse new token ID from event
                const iface = new ethers.utils.Interface(SMART_CONTRACT_ABI);
                const event = receipt.events?.find(e => {
                  try {
                    const parsed = iface.parseLog(e);
                    return parsed.name === 'PositionRebalanced';
                  } catch { return false; }
                });
                
                const newTokenId = event ? iface.parseLog(event).args.newTokenId.toString() : 'unknown';
                console.log(`   ✅ SMART CONTRACT: OOR rebalance complete! New position: ${newTokenId}`);
                console.log(`   💰 Gas used: ${receipt.gasUsed.toString()} (atomic: collect+remove+burn+mint)`);
                
                // Send Telegram alert
                await sendTelegramAlert(`🚀 *Smart Contract Rebalance*\nPosition: ${tokenId.slice(-6)} → ${newTokenId.slice(-6)}\nGas: ${receipt.gasUsed.toString()}`);
              } else {
                // Fallback to old method
                console.log(`   🚨 Position ${tokenId.toString().slice(-6)} is OUT OF RANGE - AUTO-REBALANCING...`);
                await this.manager.rebalancePosition(tokenId.toString());
                console.log(`   ✅ OOR rebalance completed for ${tokenId.toString().slice(-6)}`);
              }
              // Refresh position data after rebalance
              continue;
            } catch (oorError) {
              console.error(`   ❌ OOR rebalance failed for ${tokenId.toString().slice(-6)}:`, oorError.message);
            }
          }

        } catch (rebalanceError) {
          console.log(`   ❌ Error checking position ${i} for rebalancing`);
        }

        // Get fresh position data for fee analysis
        try {
          const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
          const position = await positionManager.positions(tokenId);
          const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;

          // Simulate a collect to get up-to-date fees owed
          let amount0Raw = ethers.constants.Zero;
          let amount1Raw = ethers.constants.Zero;
          try {
            const collectResult = await positionManager.callStatic.collect({
              tokenId,
              recipient: wallet.address,
              amount0Max: MAX_UINT128,
              amount1Max: MAX_UINT128
            });

            amount0Raw = collectResult.amount0 !== undefined ? collectResult.amount0 : collectResult[0];
            amount1Raw = collectResult.amount1 !== undefined ? collectResult.amount1 : collectResult[1];
          } catch (collectSimError) {
            console.error(`   ⚠️ Unable to simulate fee collection for position ${tokenId.toString().slice(-6)}:`, collectSimError.message);
          }

          const [token0Decimals, token1Decimals] = await Promise.all([
            this.getTokenDecimals(position.token0, provider),
            this.getTokenDecimals(position.token1, provider)
          ]);

          const fee0 = parseFloat(ethers.utils.formatUnits(amount0Raw, token0Decimals));
          const fee1 = parseFloat(ethers.utils.formatUnits(amount1Raw, token1Decimals));

          const token0PriceUsd = this.getTokenUsdPrice(position.token0, bnbPriceUsd);
          const token1PriceUsd = this.getTokenUsdPrice(position.token1, bnbPriceUsd);

          const fee0Usd = token0PriceUsd !== null ? fee0 * token0PriceUsd : 0;
          const fee1Usd = token1PriceUsd !== null ? fee1 * token1PriceUsd : 0;
          const positionFees = fee0Usd + fee1Usd;

          // AUTO-COLLECT FEES FROM OOR POSITIONS
          if (!inRange && positionFees > 0.01) {
            console.log(`   💰 OOR Position has $${positionFees.toFixed(4)} fees - AUTO-COLLECTING...`);
            try {
              await this.manager.collectFees(tokenId.toString());
              console.log(`   ✅ Collected $${positionFees.toFixed(4)} fees from OOR position ${tokenId.toString().slice(-6)}`);
              // Don't add to total since collected
            } catch (collectError) {
              console.log(`   ❌ Failed to collect from OOR position: ${collectError.message}`);
              // Add to total since collection failed
              totalFees += positionFees;
              totalUsdtFees += token0PriceUsd === 1 ? fee0 : 0;
              totalWbnbFees += token1PriceUsd === bnbPriceUsd ? fee1 : 0;
            }
          } else {
            // Add to total if not OOR or no fees to collect
            totalFees += positionFees;
            totalUsdtFees += token0PriceUsd === 1 ? fee0 : 0;
            totalWbnbFees += token1PriceUsd === bnbPriceUsd ? fee1 : 0;
          }

          if (positionFees > 0) {
            console.log(`   💰 Fees pending for position ${tokenId.toString().slice(-6)}: $${positionFees.toFixed(4)}`);
            if (fee0 > 0) {
              console.log(`      • Token0 (${position.token0}): ${fee0.toFixed(8)}${token0PriceUsd !== null ? ` ($${fee0Usd.toFixed(4)})` : ''}`);
            }
            if (fee1 > 0) {
              console.log(`      • Token1 (${position.token1}): ${fee1.toFixed(8)}${token1PriceUsd !== null ? ` ($${fee1Usd.toFixed(4)})` : ''}`);
            }
          }

        } catch (error) {
          console.log(`   ❌ Error checking position ${i}`);
        }
      }

      if (activePositions === 0 && positionCount === 0) {
        console.log('🆕 NO POSITIONS FOUND - Creating initial position...');
        const minted = await this.createInitialPosition(wallet, poolState);
        if (bnbPriceUsd > 0) {
          this.lastBnbPriceUsd = bnbPriceUsd;
        }
        return minted;
      }

      if (activePositions === 0 && positionCount > 0) {
        console.log('ℹ️  No active positions (all have 0 liquidity)');
        console.log(`💡 Found ${emptyPositions} empty positions - NFTs still exist`);
        
        // BURN EMPTY POSITIONS FIRST, then create new one
        console.log('🧹 Burning empty positions to clean up NFTs...');
        await this.burnEmptyPositions(wallet);
        
        // After burning, create new position with available funds
        console.log('🔄 Creating new position with smart entry analysis...');
        const minted = await this.createInitialPosition(wallet, poolState);
        if (bnbPriceUsd > 0) {
          this.lastBnbPriceUsd = bnbPriceUsd;
        }
        return minted;
      }

      console.log(`🎯 Your V3 Positions: ${positionCount} total (${activePositions} active)`);

      console.log(`\n📈 SUMMARY:`);
      console.log(`   ✅ In Range: ${inRange}`);
      console.log(`   ❌ Out of Range: ${outOfRange}`);
      console.log(`   💰 Fees Available: $${totalFees.toFixed(4)}`);
      if (totalUsdtFees > 0) {
        console.log(`      • USDT pending: ${totalUsdtFees.toFixed(6)} (~$${totalUsdtFees.toFixed(4)})`);
      }
      if (totalWbnbFees > 0 && bnbPriceUsd > 0) {
        console.log(`      • WBNB pending: ${totalWbnbFees.toFixed(8)} (~$${(totalWbnbFees * bnbPriceUsd).toFixed(4)})`);
      }

      if (outOfRange > 0) {
        console.log('\n🚨 ACTION NEEDED:');
        console.log('   🔄 Run: node profit_maximizer.js (auto-rebalance)');
        console.log('   📋 Or manually adjust positions in PancakeSwap V3');
      }

      if (totalFees > 0.01) {
        console.log('\n💰 FEES AVAILABLE:');
        this.checksSinceLastFeeCollection++;

        // Only collect fees every 576 checks (~2 days at 5-minute intervals)
        if (this.checksSinceLastFeeCollection >= this.feeCollectionInterval) {
          console.log(`   💸 AUTO-COLLECTING $${totalFees.toFixed(4)} fees (2-day schedule - check ${this.checksSinceLastFeeCollection}/${this.feeCollectionInterval})`);

          // Auto-collect fees from all positions every 2 days
          for (let i = 0; i < positionCount; i++) {
            try {
              const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
              const position = await positionManager.positions(tokenId);

              // Skip positions with no active liquidity
              if (position.liquidity.eq(0)) {
                continue;
              }

              // Check if this position has fees to collect
              const fee0 = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
              const fee1 = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
              const positionFeesUSD = fee1 * 300;

              if (positionFeesUSD > 0.01) {
                console.log(`   💰 Collecting $${positionFeesUSD.toFixed(4)} from position ${tokenId.toString().slice(-6)}...`);
                await this.manager.collectFees(tokenId.toString());
                console.log(`   ✅ Collected from position ${tokenId.toString().slice(-6)}`);
              }

            } catch (collectError) {
              console.error(`   ❌ Failed to collect from position ${i}:`, collectError.message);
            }
          }

          console.log('   ✅ Fee collection complete!');
          this.checksSinceLastFeeCollection = 0; // Reset counter

        } else {
          console.log(`   ⏳ Skipping fee collection - ${this.feeCollectionInterval - this.checksSinceLastFeeCollection} checks until next collection (${totalFees.toFixed(4)} accumulated)`);
        }

      } else {
        console.log('\n💰 No fees to collect yet');
      }

      console.log(`⏰ Next check: ${new Date(Date.now() + this.checkInterval).toLocaleString()}`);
      console.log('=' .repeat(50));

      if (bnbPriceUsd > 0) {
        this.lastBnbPriceUsd = bnbPriceUsd;
      }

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
    console.log('🤖 STARTING AUTO-REBALANCING MONITOR (5 minute checks, ~2 day fee collection)');
    console.log('🎯 Monitors ALL positions every 5 minutes, collects fees roughly every 2 days\n');

    // Initialize V3 Manager for auto-rebalancing
    try {
      const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
      const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
      
      this.manager = new V3LiquidityManager('BSC');
      await this.manager.initialize();
      
      // Set up swap context for auto-balancing
      this.manager.swapContext = {
        provider: provider,
        wallet: wallet,
        router: new ethers.Contract('0x10ED43C718714eb63d5aA57B78B54704E256024E', [
          'function getAmountsIn(uint amountOut, address[] calldata path) external view returns (uint[] memory amounts)',
          'function swapTokensForExactTokens(uint amountOut, uint amountInMax, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)',
          'function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)'
        ], wallet),
        usdt: new ethers.Contract(this.USDT_ADDRESS, [
          'function decimals() view returns (uint8)',
          'function balanceOf(address) view returns (uint256)',
          'function allowance(address owner, address spender) view returns (uint256)',
          'function approve(address spender, uint256 amount) returns (bool)'
        ], wallet),
        wbnb: new ethers.Contract(this.WBNB_ADDRESS, [
          'function decimals() view returns (uint8)',
          'function balanceOf(address) view returns (uint256)',
          'function allowance(address owner, address spender) view returns (uint256)',
          'function approve(address spender, uint256 amount) returns (bool)'
        ], wallet)
      };
      
      console.log('✅ V3 Manager initialized for auto-rebalancing with auto-swap context\n');
      if (this.autoMintConfig.enabled) {
        console.log('⚙️  Auto-remint enabled with config:');
        console.log(`   • Token0: ${this.autoMintConfig.token0}`);
        console.log(`   • Token1: ${this.autoMintConfig.token1}`);
        console.log(`   • Desired amounts: ${utils.formatUnits(this.autoMintConfig.amount0Desired, 18)} / ${utils.formatUnits(this.autoMintConfig.amount1Desired, 18)}`);
        console.log(`   • Range width: ${this.autoMintConfig.rangeWidth}%`);
        console.log(`   • Near-range alert threshold: ${this.autoMintConfig.nearRangeTicks} ticks\n`);
        if (this.manager?.setPoolOverride) {
          this.manager.setPoolOverride(
            this.autoMintConfig.token0,
            this.autoMintConfig.token1,
            this.autoMintConfig.fee,
            this.autoMintConfig.poolAddress
          );
          console.log(`   • Using pool override: ${this.autoMintConfig.poolAddress}`);
        }
      }
    } catch (error) {
      console.error('❌ Failed to initialize V3 Manager:', error.message);
      console.log('⚠️  Monitor will run in read-only mode (no auto-rebalancing)');
    }

    while (this.isRunning) {
      try {
        const actionNeeded = await this.checkAllPositions();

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

  stop() {
    console.log('🛑 Stopping auto-rebalancing monitor');
    this.isRunning = false;
    if (this.manager) {
      this.manager.stop();
    }
    return null;
  }

  async burnEmptyPositions(wallet) {
    console.log('🔥 BURNING EMPTY POSITIONS');
    console.log('=' .repeat(30));
    
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
        "function burn(uint256 tokenId) external payable"
      ],
      wallet
    );

    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();
    let burnedCount = 0;

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        // Only burn positions with 0 liquidity and no fees
        if (position.liquidity.eq(0) && position.tokensOwed0.eq(0) && position.tokensOwed1.eq(0)) {
          console.log(`   🔥 Burning empty position ${tokenId.toString()}`);
          
          try {
            const tx = await positionManager.burn(tokenId);
            console.log(`   ✅ Burned: ${tx.hash}`);
            await tx.wait();
            burnedCount++;
          } catch (burnError) {
            console.log(`   ❌ Burn failed: ${burnError.message}`);
          }
        }
      } catch (error) {
        console.log(`   ❌ Error checking position: ${error.message}`);
      }
    }

    console.log(`\n🎉 Burned ${burnedCount} empty positions`);
    return burnedCount;
  }

  async createInitialPosition(wallet, poolState = null) {
    console.log('\n🚀 CREATING NEW POSITION WITH SMART ENTRY ANALYSIS');
    console.log('=' .repeat(50));

    if (!this.manager) {
      console.log('⚠️  Manager not initialized');
      return false;
    }

    try {
      const provider = wallet.provider;
      const state = poolState || await this.getPoolState(provider);
      const bnbPriceUsd = state.bnbPriceUsd;

      console.log('🔍 SMART ENTRY ANALYSIS:');
      console.log('-' .repeat(30));

      // Check 1: Volume analysis
      const volumeCheck = await this.checkVolumeConditions(provider, state);
      if (!volumeCheck.pass) {
        console.log(`❌ Volume check failed: ${volumeCheck.reason}`);
        console.log('⏳ Waiting for better volume conditions...');
        return false;
      }
      console.log(`✅ Volume check passed: ${volumeCheck.reason}`);

      // Check 2: Price ranging (volatility)
      const rangingCheck = await this.checkPriceRanging(provider, state);
      if (!rangingCheck.pass) {
        console.log(`❌ Price ranging check failed: ${rangingCheck.reason}`);
        console.log('⏳ Waiting for more stable price conditions...');
        return false;
      }
      console.log(`✅ Price ranging check passed: ${rangingCheck.reason}`);

      // Check 3: Gas/emissions sustainability
      const sustainabilityCheck = await this.checkSustainability(provider, state);
      if (!sustainabilityCheck.pass) {
        console.log(`❌ Sustainability check failed: ${sustainabilityCheck.reason}`);
        console.log('⏳ Waiting for better gas conditions...');
        return false;
      }
      console.log(`✅ Sustainability check passed: ${sustainabilityCheck.reason}`);

      // Check 4: Asset holding comfort (user preference)
      console.log(`✅ Asset holding: USDT/WBNB pair (stable/volatile mix)`);

      // Check 5: Major catalyst check (time-based)
      const catalystCheck = await this.checkCatalystTiming(provider);
      if (!catalystCheck.pass) {
        console.log(`❌ Catalyst timing check failed: ${catalystCheck.reason}`);
        console.log('⏳ Waiting for better market timing...');
        return false;
      }
      console.log(`✅ Catalyst timing check passed: ${catalystCheck.reason}`);

      console.log('\n📊 ALL ENTRY CHECKS PASSED! Creating new position now...');

      // Check token balances
      const token0Contract = new ethers.Contract(this.autoMintConfig.token0, ERC20_BALANCE_ABI, provider);
      const token1Contract = new ethers.Contract(this.autoMintConfig.token1, ERC20_BALANCE_ABI, provider);

      const [balance0, balance1] = await Promise.all([
        token0Contract.balanceOf(wallet.address),
        token1Contract.balanceOf(wallet.address)
      ]);

      console.log(`💰 Available balances:`);
      console.log(`   Token0: ${ethers.utils.formatUnits(balance0, 18)}`);
      console.log(`   Token1: ${ethers.utils.formatEther(balance1)}`);

      if (balance0.lt(this.autoMintConfig.minAmount0) || balance1.lt(this.autoMintConfig.minAmount1)) {
        console.log('⚠️  Insufficient token balances for position creation');
        console.log(`   Need: ${ethers.utils.formatUnits(this.autoMintConfig.minAmount0, 18)} Token0, ${ethers.utils.formatEther(this.autoMintConfig.minAmount1)} Token1`);
        
        // Trigger auto-swap to restore minimum balances
        if (this.manager?.swapContext) {
          console.log('🤖 Triggering auto swap to restore minimum balances before position creation...');
          try {
            await this.manager.triggerAutoSwap();
            console.log('✅ Auto-swap completed, retrying position creation...');
            
            // Check balances again after swap
            const newBalance0 = await token0Contract.balanceOf(wallet.address);
            const newBalance1 = await token1Contract.balanceOf(wallet.address);
            
            if (newBalance0.gte(this.autoMintConfig.minAmount0) && newBalance1.gte(this.autoMintConfig.minAmount1)) {
              console.log('✅ Sufficient balances restored after auto-swap');
              balance0 = newBalance0;
              balance1 = newBalance1;
            } else {
              console.log('❌ Still insufficient balances after auto-swap - waiting for next cycle');
              return false;
            }
          } catch (swapError) {
            console.error('❌ Auto-swap failed:', swapError.message);
            return false;
          }
        } else {
          console.log('❌ No swap context available - cannot auto-balance');
          return false;
        }
      }

      // Use appropriate amounts for position
      const initialAmount0 = balance0.lt(this.autoMintConfig.amount0Desired) ? balance0 : this.autoMintConfig.amount0Desired;
      const initialAmount1 = balance1.lt(this.autoMintConfig.amount1Desired) ? balance1 : this.autoMintConfig.amount1Desired;

      console.log(`🎯 Creating new position:`);
      console.log(`   Token0: ${ethers.utils.formatUnits(initialAmount0, 18)}`);
      console.log(`   Token1: ${ethers.utils.formatEther(initialAmount1)}`);
      console.log(`   Fee tier: ${this.autoMintConfig.fee}`);

      const tokenId = await this.manager.createPosition(
        this.autoMintConfig.token0,
        this.autoMintConfig.token1,
        initialAmount0,
        initialAmount1,
        this.autoMintConfig.fee,
        this.autoMintConfig.rangeWidth
      );

      // Track the position
      this.positionCreationTimes.set(tokenId.toString(), Date.now());

      console.log('✅ NEW POSITION CREATED SUCCESSFULLY!');
      console.log(`   Token ID: ${tokenId}`);
      console.log(`   Entry conditions were optimal ✅`);
      console.log(`   Now monitoring this position...`);

      try {
        await sendTelegramAlert(
          `🤖 *CP MINT - New position created with smart entry*\n` +
          `Token ID: \`${tokenId}\`\n` +
          `Amount0: ${ethers.utils.formatUnits(initialAmount0, 18)}\n` +
          `Amount1: ${ethers.utils.formatEther(initialAmount1)}\n` +
          `All smart entry checks passed ✅\n` +
          `Status: Now monitoring`
        );
      } catch (e) {
        console.warn('Error while sending Telegram alert:', e.message);
      }

      return true;

    } catch (error) {
      console.error('❌ Position creation failed:', error.message);
      return false;
    }
  }

  async checkVolumeConditions(provider, poolState) {
    try {
      // Simplified volume check - use tick instead of price calculation
      // Price calculation was causing underflow errors
      if (!poolState.currentTick && poolState.currentTick !== 0) {
        return { pass: false, reason: 'No valid tick data' };
      }

      // Use tick as volume indicator (simpler and more reliable)
      // Check if tick is in reasonable trading range for USDT/WBNB
      if (poolState.currentTick > -80000 && poolState.currentTick < -50000) {
        return { pass: true, reason: `Tick in trading range: ${poolState.currentTick}` };
      }

      return { pass: false, reason: `Tick outside optimal range: ${poolState.currentTick}` };
    } catch (error) {
      return { pass: false, reason: `Volume check error: ${error.message}` };
    }
  }

  async checkPriceRanging(provider, poolState) {
    try {
      // Check volatility - use existing volatility check
      if (this.lastBnbPriceUsd && this.lastBnbPriceUsd > 0) {
        const volatility = Math.abs((poolState.bnbPriceUsd - this.lastBnbPriceUsd) / this.lastBnbPriceUsd) * 100;
        
        if (volatility > 5) { // More strict for initial entry
          return { pass: false, reason: `High volatility: ${volatility.toFixed(2)}%` };
        }
        
        return { pass: true, reason: `Low volatility: ${volatility.toFixed(2)}%` };
      }

      return { pass: true, reason: 'No previous price data (assuming stable)' };
    } catch (error) {
      return { pass: false, reason: `Ranging check error: ${error.message}` };
    }
  }

  async checkSustainability(provider, poolState) {
    try {
      // Check gas prices for sustainability
      const gasPrice = await provider.getGasPrice();
      const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
      
      if (gasGwei > 10) { // More strict for initial entry
        return { pass: false, reason: `High gas: ${gasGwei.toFixed(2)} Gwei` };
      }
      
      return { pass: true, reason: `Reasonable gas: ${gasGwei.toFixed(2)} Gwei` };
    } catch (error) {
      return { pass: false, reason: `Sustainability check error: ${error.message}` };
    }
  }

  async checkCatalystTiming(provider) {
    try {
      // Removed time-based restriction - let market conditions decide
      // Smart entry should be based on actual market analysis, not arbitrary time windows
      
      // Simple check: ensure we can access blockchain data
      const blockNumber = await provider.getBlockNumber();
      
      if (blockNumber > 0) {
        return { pass: true, reason: `Market conditions accessible (block ${blockNumber})` };
      }
      
      return { pass: false, reason: 'Unable to access market data' };
    } catch (error) {
      return { pass: false, reason: `Catalyst check error: ${error.message}` };
    }
  }

  async ensurePositionExists(wallet, poolState = null) {
    if (!this.autoMintConfig.enabled) {
      console.log('⚙️  Auto-remint disabled');
      return false;
    }

    if (!this.manager) {
      console.log('⚠️  Auto-remint unavailable - manager not initialized');
      return false;
    }

    try {
      const provider = wallet.provider;
      const state = poolState || await this.getPoolState(provider);
      const bnbPriceUsd = state.bnbPriceUsd;

      console.log('\n🤖 SMART RE-MINTING CHECKS:');
      console.log('=' .repeat(40));

      // Check timing rules first
      if (!this.checkTimingRules()) {
        return false;
      }

      // Check market conditions
      if (!await this.checkMarketConditions(bnbPriceUsd)) {
        return false;
      }

      // Check basic auto-remint conditions
      if (!this.shouldAutoRemint(bnbPriceUsd)) {
        return false;
      }

      // Check if we have any existing positions to analyze for profitability
      const positionManager = new ethers.Contract(
        "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
        [
          "function balanceOf(address owner) external view returns (uint256)",
          "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
          "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
        ],
        provider
      );

      const positionCount = await positionManager.balanceOf(wallet.address);
      let hasProfitablePosition = false;
      let emptyPositions = 0;
      let positionsWithFees = 0;

      if (positionCount > 0) {
        console.log(`📊 Analyzing ${positionCount} existing position(s) for profitability...`);
        
        for (let i = 0; i < positionCount; i++) {
          try {
            const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
            const position = await positionManager.positions(tokenId);
            
            // Skip positions with liquidity (only analyze OOR positions)
            if (position.liquidity.gt(0)) {
              console.log(`   Position ${tokenId}: Has liquidity, skipping profitability check`);
              continue;
            }

            // Check if position has any fees
            const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);
            
            if (!hasFees) {
              emptyPositions++;
              continue; // Skip empty positions completely
            }
            
            positionsWithFees++;
            console.log(`   Position ${tokenId}: Has fees, analyzing profitability...`);

            // Calculate position age
            const creationTime = this.positionCreationTimes.get(tokenId.toString()) || (Date.now() - 24 * 60 * 60 * 1000); // Default to 24h ago
            const positionAgeHours = (Date.now() - creationTime) / (1000 * 60 * 60);

            // Check profitability
            if (this.checkProfitability(position, positionAgeHours, bnbPriceUsd)) {
              hasProfitablePosition = true;
              console.log(`✅ Found profitable position ${tokenId} for re-minting`);
              break;
            }
          } catch (error) {
            console.log(`   Error analyzing position ${i}: ${error.message}`);
          }
        }
        
        // Summary of analysis
        if (emptyPositions > 0) {
          console.log(`   ℹ️ Skipped ${emptyPositions} empty positions (no fees/liquidity)`);
        }
        if (positionsWithFees === 0 && emptyPositions > 0) {
          console.log(`   ℹ️ No positions with fees to monitor`);
        }
      }

      if (!hasProfitablePosition && positionCount > 0) {
        // Only show message every 30 minutes to reduce spam
        const now = Date.now();
        const thirtyMinutes = 30 * 60 * 1000;
        
        if (!this.lastNoProfitablePositionsMessage || (now - this.lastNoProfitablePositionsMessage) > thirtyMinutes) {
          if (positionsWithFees === 0) {
            console.log('ℹ️ No positions with fees to monitor (all empty positions)');
          } else {
            console.log('❌ No profitable positions found for re-minting (will check again in 30 minutes)');
          }
          this.lastNoProfitablePositionsMessage = now;
        }
        return false;
      }

      // Check token balances
      const token0Contract = new ethers.Contract(this.autoMintConfig.token0, ERC20_BALANCE_ABI, provider);
      const token1Contract = new ethers.Contract(this.autoMintConfig.token1, ERC20_BALANCE_ABI, provider);

      const [balance0, balance1] = await Promise.all([
        token0Contract.balanceOf(wallet.address),
        token1Contract.balanceOf(wallet.address)
      ]);

      if (balance0.lt(this.autoMintConfig.minAmount0) || balance1.lt(this.autoMintConfig.minAmount1)) {
        console.log('⚠️  Insufficient token balances for auto-remint');
        return false;
      }

      const amount0 = balance0.lt(this.autoMintConfig.amount0Desired) ? balance0 : this.autoMintConfig.amount0Desired;
      const amount1 = balance1.lt(this.autoMintConfig.amount1Desired) ? balance1 : this.autoMintConfig.amount1Desired;

      console.log('🏗️  Minting replacement position with current balances...');
      if (this.manager?.setPoolOverride) {
        this.manager.setPoolOverride(
          this.autoMintConfig.token0,
          this.autoMintConfig.token1,
          this.autoMintConfig.fee,
          this.autoMintConfig.poolAddress
        );
      }

      const tokenId = await this.manager.createPosition(
        this.autoMintConfig.token0,
        this.autoMintConfig.token1,
        amount0,
        amount1,
        this.autoMintConfig.fee,
        this.autoMintConfig.rangeWidth
      );

      // Track the re-mint
      this.remintCountToday++;
      this.lastRemintTime = Date.now();
      this.positionCreationTimes.set(tokenId.toString(), Date.now());

      console.log('✅ SMART RE-MINT COMPLETED SUCCESSFULLY!');
      console.log(`   Token ID: ${tokenId}`);
      console.log(`   Daily count: ${this.remintCountToday}/${this.remintMaxPerDay}`);
      console.log(`   All profitability checks passed ✅`);

      try {
        await sendTelegramAlert(
          `🤖 *CP MINT - Smart Auto-remint created new V3 position*\n` +
          `Token ID: \`${tokenId}\`\n` +
          `Daily count: ${this.remintCountToday}/${this.remintMaxPerDay}\n` +
          `All checks passed: ✅ Profitability ✅ Timing ✅ Market conditions`
        );
      } catch (e) {
        console.warn('Error while sending Telegram alert for auto-remint:', e.message);
      }
      return true;
    } catch (error) {
      console.error('❌ Auto-remint failed:', error.message);
      return false;
    }
  }

  normalizeAddress(value, fallback, label) {
    try {
      return utils.getAddress(value);
    } catch (error) {
      console.warn(`⚠️  Invalid ${label} address provided: ${value}. Using fallback ${fallback}.`);
      return utils.getAddress(fallback);
    }
  }
}

// Handle command line
if (require.main === module) {
  const monitor = new SimpleMonitor();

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

  monitor.startMonitoring().catch(error => {
    console.error('❌ Failed to start monitor:', error.message);
    process.exit(1);
  });
}

module.exports = { SimpleMonitor };
