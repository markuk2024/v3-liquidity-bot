#!/usr/bin/env node
/**
 * fresh_start_leveraged.js
 *
 * Extends the original freshStart flow to optionally open a leveraged LP position
 * via a generic leveraged-vault interface, monitor the resulting vault health (LTV),
 * and trigger partial or emergency unwind actions based on thresholds.
 *
 * IMPORTANT: Replace placeholder ABIs, addresses, and method names with the actual
 * protocol details for your leveraged platform (Alpaca, Magpie, etc.).
 */

require('dotenv').config();
const { ethers } = require('ethers');

// -----------------------------------------------------------------------------
// Defaults / constants
// -----------------------------------------------------------------------------
const utils = ethers.utils;
const BPS_DENOMINATOR = 10_000;
const GAS_BUFFER_NATIVE = utils.parseEther(process.env.GAS_BUFFER_NATIVE || '0.02');

const DEFAULT_USDT = utils.getAddress(process.env.DEFAULT_USDT || '0x55d398326f99059fF775485246999027B3197955');
const DEFAULT_WBNB = utils.getAddress(process.env.DEFAULT_WBNB || '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');

// -----------------------------------------------------------------------------
// Minimal ABIs (placeholders; replace with protocol ABIs)
// -----------------------------------------------------------------------------
const ERC20_MIN_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)'
];

const VAULT_ABI = [
  'function depositCollateral(address token0, address token1, uint256 amount0, uint256 amount1) returns (uint256 vaultId)',
  'function openLeveragedPosition(uint256 vaultId, uint256 borrow0, uint256 borrow1, bytes dexParams) returns (uint256 positionId)',
  'function positionInfo(uint256 positionId) view returns (uint256 health, uint256 debtValue)',
  'function partialUnwind(uint256 vaultId, uint256 percentBps) returns (bool)',
  'function emergencyClose(uint256 vaultId) returns (bool)',
  'function nextPositionID() view returns (uint256)',
  'function deposit(uint256 amount) payable returns (uint256)',
  'function work(uint256 id, address worker, uint256 principalAmount, uint256 borrowAmount, uint256 maxReturn, bytes calldata data) external payable',
  'event Work(uint256 indexed id, uint256 loan)'
];

const WORKER_ABI = [
  'function work(uint256 id, uint256 principalAmount, uint256 loan, uint256 maxReturn, bytes calldata data) external returns (uint256)',
  'function positionInfo(uint256 id) external view returns (uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256)',
  'event Work(uint256 indexed id, uint256 loan)'
];

const ROUTER_ABI = [
  'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) returns (uint256[] memory amounts)',
  'function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline) external returns (uint256 amountA, uint256 amountB, uint256 liquidity)'
];

const CHAINLINK_FEED_ABI = [
  'function latestRoundData() view returns (uint80,uint256,uint256,uint256,uint80)',
  'function decimals() view returns (uint8)'
];

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function parseUnitsSafe(amountStr, decimals) {
  const value = String(amountStr ?? '').trim();
  if (!value) throw new Error('Missing amount value');
  const [whole, fraction = ''] = value.split('.');
  const truncatedFraction = fraction.slice(0, decimals);
  const sanitized = truncatedFraction ? `${whole}.${truncatedFraction}` : whole;
  return utils.parseUnits(sanitized, decimals);
}

async function approveIfNecessary(tokenAddress, wallet, spender, amount, logPrefix = '') {
  if (!amount || amount.isZero()) return;
  const token = new ethers.Contract(tokenAddress, ERC20_MIN_ABI, wallet);
  let allowance = ethers.BigNumber.from(0);
  try {
    allowance = await token.allowance(wallet.address, spender);
  } catch (allowanceErr) {
    console.warn(`${logPrefix}⚠️ Could not check allowance for ${tokenAddress}: ${allowanceErr.message || allowanceErr}`);
  }
  if (allowance.gte(amount)) return;
  console.log(`${logPrefix}🔓 Approving ${spender} to spend ${utils.formatUnits(amount)} of ${tokenAddress}`);
  const tx = await token.approve(spender, ethers.constants.MaxUint256);
  await tx.wait();
  console.log(`${logPrefix}✅ Approval complete`);
}

const CHAINLINK_FALLBACKS = {
  USDT: '0x92A1587A6F1dC36cE3d6BAfA7680C942D8f0fC81',
  WBNB: '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE',
  BTCB: '0x5741306c21795FdCBb9b265Ea0255F499DFe515C'
};

async function fetchChainlinkPrice(symbol, provider) {
  const envKey = `CHAINLINK_FEED_${symbol.toUpperCase()}`;
  const address = process.env[envKey] || CHAINLINK_FALLBACKS[symbol.toUpperCase()];
  if (!address) throw new Error(`Missing Chainlink feed address for ${symbol}. Set ${envKey}.`);
  const feed = new ethers.Contract(address, CHAINLINK_FEED_ABI, provider);
  const decimals = await feed.decimals();
  const [, answer] = await feed.latestRoundData();
  return Number(utils.formatUnits(answer, decimals));
}

async function notifyOperator(message) {
  const webhook = process.env.ALERT_WEBHOOK;
  if (!webhook) {
    console.log(`NOTIFY: ${message}`);
    return;
  }

  try {
    const fetch = require('node-fetch');
    await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message })
    });
  } catch (err) {
    console.warn('⚠️ Failed to post webhook notification:', err.message || err);
  }
}

function buildDexParams({ poolAddress, feeTier, tickLower, tickUpper }) {
  return ethers.utils.defaultAbiCoder.encode(
    ['address', 'uint24', 'int24', 'int24'],
    [poolAddress ?? ethers.constants.AddressZero, feeTier, tickLower ?? -600, tickUpper ?? 600]
  );
}

function computeBorrowAmounts({
  depositToken0,
  depositToken1,
  priceToken0,
  priceToken1,
  leverage,
  token0Decimals,
  token1Decimals
}) {
  const deposit0Human = Number(utils.formatUnits(depositToken0, token0Decimals));
  const deposit1Human = Number(utils.formatUnits(depositToken1, token1Decimals));
  const depositUsd = deposit0Human * priceToken0 + deposit1Human * priceToken1;
  const targetExposure = depositUsd * leverage;
  const borrowUsd = Math.max(targetExposure - depositUsd, 0);

  if (borrowUsd === 0) {
    return {
      borrowToken0: ethers.constants.Zero,
      borrowToken1: ethers.constants.Zero,
      depositUsd,
      targetExposure,
      borrowUsd
    };
  }

  const share0 = deposit0Human * priceToken0;
  const share1 = deposit1Human * priceToken1;
  const totalShare = share0 + share1 || 1;

  const borrowUsdToken0 = (share0 / totalShare) * borrowUsd;
  const borrowUsdToken1 = (share1 / totalShare) * borrowUsd;

  const borrowToken0 = borrowUsdToken0 > 0
    ? utils.parseUnits((borrowUsdToken0 / priceToken0).toFixed(Math.min(token0Decimals, 8)), token0Decimals)
    : ethers.constants.Zero;
  const borrowToken1 = borrowUsdToken1 > 0
    ? utils.parseUnits((borrowUsdToken1 / priceToken1).toFixed(Math.min(token1Decimals, 8)), token1Decimals)
    : ethers.constants.Zero;

  return {
    borrowToken0,
    borrowToken1,
    depositUsd,
    targetExposure,
    borrowUsd
  };
}

async function ensureGasBuffer(provider, wallet) {
  const nativeBalance = await provider.getBalance(wallet.address);
  if (nativeBalance.lt(GAS_BUFFER_NATIVE)) {
    console.log('⚠️ Native balance below emergency gas buffer. Top up to ensure unwind transactions succeed.');
  }
}

// -----------------------------------------------------------------------------
// Main leveraged fresh start flow
// -----------------------------------------------------------------------------
async function runFreshStartLeveraged() {
  console.log('🆕 fresh_start_leveraged :: bootstrap leveraged LP position');
  console.log('='.repeat(72));

  const providerUrl = process.env.PROVIDER_URL;
  const privateKey = process.env.PRIVATE_KEY;
  if (!providerUrl || !privateKey) {
    throw new Error('Missing PROVIDER_URL or PRIVATE_KEY in environment');
  }

  const provider = new ethers.providers.JsonRpcProvider(providerUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  console.log(`👤 Wallet: ${wallet.address}`);

  const token0Address = utils.getAddress(process.env.FRESH_START_TOKEN0 || DEFAULT_USDT);
  const token1Address = utils.getAddress(process.env.FRESH_START_TOKEN1 || DEFAULT_WBNB);
  const poolOverride = process.env.FRESH_START_POOL ? utils.getAddress(process.env.FRESH_START_POOL) : null;
  const feeTier = parseInt(process.env.FRESH_START_FEE || '3000', 10);

  const token0 = new ethers.Contract(token0Address, ERC20_MIN_ABI, provider);
  const token1 = new ethers.Contract(token1Address, ERC20_MIN_ABI, provider);
  const [dec0, dec1] = await Promise.all([token0.decimals(), token1.decimals()]);
  const [bal0, bal1] = await Promise.all([token0.balanceOf(wallet.address), token1.balanceOf(wallet.address)]);

  console.log(`💰 Balances -> token0: ${utils.formatUnits(bal0, dec0)}, token1: ${utils.formatUnits(bal1, dec1)}`);
  await ensureGasBuffer(provider, wallet);

  const spendPercent = Math.min(Math.max(parseFloat(process.env.FRESH_START_SPEND_PERCENT || '10'), 0), 100) / 100;
  const spendBps = Math.round(spendPercent * BPS_DENOMINATOR);

  let desiredToken0 = process.env.FRESH_START_TOKEN0_AMOUNT
    ? parseUnitsSafe(process.env.FRESH_START_TOKEN0_AMOUNT, dec0)
    : bal0.mul(spendBps).div(BPS_DENOMINATOR);

  let desiredToken1 = process.env.FRESH_START_TOKEN1_AMOUNT
    ? parseUnitsSafe(process.env.FRESH_START_TOKEN1_AMOUNT, dec1)
    : bal1.mul(spendBps).div(BPS_DENOMINATOR);

  if (desiredToken0.gt(bal0)) desiredToken0 = bal0;
  if (desiredToken1.gt(bal1)) desiredToken1 = bal1;

  console.log(`🎯 Using token amounts -> token0: ${utils.formatUnits(desiredToken0, dec0)}, token1: ${utils.formatUnits(desiredToken1, dec1)}`);

  const isLeveraged = String(process.env.FRESH_START_LEVERAGED || 'false').toLowerCase() === 'true';
  if (!isLeveraged) {
    console.log('ℹ️ FRESH_START_LEVERAGED=false -> run standard fresh_start.js instead.');
    console.log('Tip: node fresh_start.js to mint a non-leveraged position.');
    return;
  }

  const leveragedVaultAddr = process.env.LEVERAGED_VAULT;
  const dexRouterAddr = process.env.DEX_ROUTER;
  const workerAddrRaw = process.env.WORKER_ADDRESS;
  if (!leveragedVaultAddr || !dexRouterAddr || !workerAddrRaw) {
    throw new Error('Set LEVERAGED_VAULT, DEX_ROUTER, and WORKER_ADDRESS env variables for leveraged flow.');
  }
  const workerAddr = utils.getAddress(workerAddrRaw);

  const leverageMultiplier = parseFloat(process.env.FRESH_START_LEVERAGE || '3');
  if (!Number.isFinite(leverageMultiplier) || leverageMultiplier < 1.1) {
    throw new Error('FRESH_START_LEVERAGE must be >= 1.1');
  }

  const leveragedVault = new ethers.Contract(leveragedVaultAddr, VAULT_ABI, wallet);
  const dexRouter = new ethers.Contract(dexRouterAddr, ROUTER_ABI, wallet);
  const worker = new ethers.Contract(workerAddr, WORKER_ABI, wallet);
  const ibToken = new ethers.Contract(leveragedVaultAddr, ERC20_MIN_ABI, provider);

  console.log('Vault code size:', (await provider.getCode(leveragedVaultAddr)).length);
  console.log('Worker code size:', (await provider.getCode(workerAddr)).length);

  await approveIfNecessary(token1Address, wallet, leveragedVaultAddr, desiredToken1, '[vault] ');

  const lpAddress = '0x16b9a82891338f9bA80E2D6970FddA79D1eb0daE';

  console.log('📥 Adding liquidity to get LP tokens...');
  let ibAmount = null;
  try {
    await approveIfNecessary(token0Address, wallet, dexRouterAddr, desiredToken0, '[router] ');
    await approveIfNecessary(token1Address, wallet, dexRouterAddr, desiredToken1, '[router] ');

    const addLiqTx = await dexRouter.addLiquidity(
      token0Address,
      token1Address,
      desiredToken0,
      desiredToken1,
      0,
      0,
      wallet.address,
      Math.floor(Date.now() / 1000) + 600
    );
    await addLiqTx.wait();

    const lpToken = new ethers.Contract(lpAddress, ERC20_MIN_ABI, provider);
    let lpBalance = await lpToken.balanceOf(wallet.address);
    if (lpBalance.isZero()) {
      throw new Error('LP tokens not received after addLiquidity');
    }
    ibAmount = lpBalance;

    await approveIfNecessary(lpAddress, wallet, leveragedVaultAddr, ibAmount, '[vault] ');
    console.log('Depositing LP tokens to vault...');
    const depositTx = await leveragedVault.deposit(ibAmount);
    await depositTx.wait();
    console.log(`✅ Deposited LP principal: ${utils.formatUnits(ibAmount, 18)}`);
  } catch (err) {
    console.error('❌ LP addition/deposit failed:', err.message || err);
    await notifyOperator(`LP addition/deposit failed: ${err.message || err}`);
    return;
  }

  await approveIfNecessary(leveragedVaultAddr, wallet, workerAddr, ibAmount, '[worker] ');
  await approveIfNecessary(token0Address, wallet, workerAddr, desiredToken0, '[worker token0] ');

  let priceToken0 = 1;
  let priceToken1 = 1;
  try {
    priceToken0 = await fetchChainlinkPrice('USDT', provider);
  } catch (err) {
    console.warn('⚠️ Chainlink price for USDT missing. Assuming $1.');
  }
  try {
    priceToken1 = await fetchChainlinkPrice('WBNB', provider);
  } catch (err) {
    console.warn('⚠️ Chainlink price for WBNB missing. Provide CHAINLINK_FEED_WBNB for accurate LTV math.');
    if (priceToken1 === 1) {
      throw new Error('Cannot compute leverage without WBNB price. Set CHAINLINK_FEED_WBNB env var.');
    }
  }

  const borrowMetrics = computeBorrowAmounts({
    depositToken0: desiredToken0,
    depositToken1: desiredToken1,
    priceToken0,
    priceToken1,
    leverage: leverageMultiplier,
    token0Decimals: dec0,
    token1Decimals: dec1
  });

  console.log(`📈 Deposited ≈ $${borrowMetrics.depositUsd.toFixed(2)}. Target exposure $${borrowMetrics.targetExposure.toFixed(2)} (x${leverageMultiplier}).`);
  console.log(`💸 Borrow target -> token0: ${utils.formatUnits(borrowMetrics.borrowToken0, dec0)}, token1: ${utils.formatUnits(borrowMetrics.borrowToken1, dec1)}`);

  const dexData = ethers.utils.defaultAbiCoder.encode(
    ['address', 'address', 'uint256', 'uint256', 'uint256', 'uint256', 'address'],
    [
      token0Address,
      token1Address,
      borrowMetrics.borrowToken0,
      borrowMetrics.borrowToken1,
      0,
      0,
      wallet.address
    ]
  );

  let positionId = null;
  try {
    console.log('⚙️ Opening leveraged position via vault.work(...)');
    try {
      await leveragedVault.callStatic.work(
        0,
        workerAddr,
        ibAmount,
        borrowMetrics.borrowToken1,
        0,
        dexData
      );
      console.log('callStatic work succeeded');
    } catch (staticErr) {
      console.log('callStatic work failed:', staticErr.message || staticErr);
      throw staticErr;
    }

    const tx = await leveragedVault.work(
      0,
      workerAddr,
      ibAmount,
      borrowMetrics.borrowToken1,
      0,
      dexData,
      { gasLimit: 10_000_000 }
    );
    const receipt = await tx.wait();

    console.log('Receipt events:', receipt.events?.map(e => ({ event: e.event, args: e.args })));
    console.log('Receipt logs:', receipt.logs?.map(l => ({ address: l.address, topics: l.topics })));

    const workTopic = worker.interface.getEventTopic('Work');
    const workLog = receipt.logs?.find(log =>
      log.address.toLowerCase() === workerAddr.toLowerCase() &&
      log.topics?.[0] === workTopic
    );
    if (workLog) {
      const parsed = worker.interface.parseLog(workLog);
      if (parsed?.args?.id) {
        positionId = parsed.args.id.toString();
      }
    }

    if (!positionId) {
      throw new Error('Work event missing positionId.');
    }
    console.log(`✅ Leveraged position opened (positionId=${positionId ?? 'UNKNOWN'}).`);
  } catch (err) {
    console.error('❌ Failed to open leveraged position:', err.message || err);
    await notifyOperator(`Failed to open leveraged position: ${err.message || err}`);
    return;
  }

  const monitorIntervalMs = parseInt(process.env.MONITOR_INTERVAL_SECS || '30', 10) * 1000;
  const safeLtvBps = parseInt(process.env.MONITOR_SAFE_LTV_BPS || '8000', 10);
  const emergencyLtvBps = parseInt(process.env.MONITOR_EMERGENCY_LTV_BPS || '8500', 10);
  const partialUnwindBps = parseInt(process.env.MONITOR_PARTIAL_UNWIND_BPS || '2500', 10);

  console.log(`🛡️ Monitoring enabled: interval=${monitorIntervalMs / 1000}s, safe=${safeLtvBps}bps, emergency=${emergencyLtvBps}bps, partial=${partialUnwindBps}bps.`);

  let stopMonitor = false;
  process.once('SIGINT', () => { stopMonitor = true; });
  process.once('SIGTERM', () => { stopMonitor = true; });

  async function monitorLoop() {
    while (!stopMonitor) {
      try {
        const info = await worker.positionInfo(positionId);
        const usedAmount = ethers.BigNumber.from(info[0] || 0);
        const debtBn = ethers.BigNumber.from(info[1] || 0);
        const equityValueBn = ethers.BigNumber.from(info[3] || 0);
        const positionValueBn = ethers.BigNumber.from(info[4] || 0);

        const bnbPrice = await fetchChainlinkPrice('WBNB', provider);
        const equityUsd = Number(utils.formatUnits(equityValueBn, 18));
        const debtToken = Number(utils.formatUnits(debtBn, 18));
        const debtUsd = debtToken * bnbPrice;
        const positionUsd = Number(utils.formatUnits(positionValueBn, 18));

        const ltv = equityUsd > 0 ? Math.round((debtUsd / equityUsd) * BPS_DENOMINATOR) : 0;

        console.log(`[@monitor] position ${positionId} equity≈$${equityUsd.toFixed(2)} debt≈$${debtUsd.toFixed(2)} position≈$${positionUsd.toFixed(2)} LTV=${ltv}bps`);

        if (ltv >= emergencyLtvBps) {
          console.log('🚨 Emergency threshold breached. Manual intervention required (implement worker unwind).');
          await notifyOperator(`Emergency: position ${positionId} LTV ${ltv}bps ≥ ${emergencyLtvBps}bps`);
          stopMonitor = true;
          break;
        }

        if (ltv >= safeLtvBps) {
          console.log('⚠️ Safe-LTV threshold reached. Consider partial unwind via worker withdraw/repay.');
          await notifyOperator(`Position ${positionId} LTV ${ltv}bps ≥ ${safeLtvBps}bps. Consider manual partial unwind of ${partialUnwindBps}bps.`);
        }
      } catch (err) {
        console.error('Monitor loop error:', err.message || err);
        await notifyOperator(`Monitor error for position ${positionId}: ${err.message || err}`);
      }

      if (!stopMonitor) {
        await new Promise(resolve => setTimeout(resolve, monitorIntervalMs));
      }
    }

    console.log('🛑 Monitor stopped.');
  }

  monitorLoop().catch(err => {
    console.error('Monitor crashed:', err.message || err);
  });

  console.log('🎉 Leveraged setup complete. Monitor running in background.');
}

if (require.main === module) {
  runFreshStartLeveraged().catch(err => {
    console.error('fresh_start_leveraged failed:', err.message || err);
    process.exit(1);
  });
}

module.exports = {
  runFreshStartLeveraged
};
