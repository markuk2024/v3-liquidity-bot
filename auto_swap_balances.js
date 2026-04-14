#!/usr/bin/env node

require('dotenv').config();
const { ethers } = require('ethers');

const ROUTER_ADDRESS = '0x10ED43C718714eb63d5aA57B78B54704E256024E'; // PancakeSwap V2 router
const USDT_ADDRESS = ethers.utils.getAddress('0x55d398326f99059fF775485246999027B3197955');
const WBNB_ADDRESS = ethers.utils.getAddress('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');

const ERC20_ABI = [
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)'
];

const ROUTER_ABI = [
  'function getAmountsIn(uint amountOut, address[] calldata path) external view returns (uint[] memory amounts)',
  'function swapTokensForExactTokens(uint amountOut, uint amountInMax, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)',
  'function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)'
];

const DEFAULT_MIN_USDT = process.env.FRESH_START_TOKEN0_AMOUNT || '23';
const DEFAULT_MIN_WBNB = process.env.FRESH_START_TOKEN1_AMOUNT || '0.023';
const MIN_USDT_RAW = process.env.AUTO_SWAP_MIN_USDT || DEFAULT_MIN_USDT;
const MIN_WBNB_RAW = process.env.AUTO_SWAP_MIN_WBNB || DEFAULT_MIN_WBNB;

const SLIPPAGE_BPS = parseInt(process.env.AUTO_SWAP_SLIPPAGE_BPS || '300', 10); // default 3%
const DEADLINE_BUFFER_SECONDS = parseInt(process.env.AUTO_SWAP_DEADLINE || '600', 10); // 10 minutes

function applySlippage(amount, bps, direction = 'up') {
  if (bps <= 0) return amount;
  const multiplier = ethers.BigNumber.from(10000 + (direction === 'up' ? bps : -bps));
  return amount.mul(multiplier).div(10000);
}

async function ensureAllowance(tokenContract, owner, spender, requiredAmount, log = console.log) {
  const allowance = await tokenContract.allowance(owner, spender);
  if (allowance.gte(requiredAmount)) {
    return;
  }

  log(`🔓 Approving ${tokenContract.address} for ${spender}...`);
  const tx = await tokenContract.approve(spender, ethers.constants.MaxUint256);
  await tx.wait();
  log('✅ Approval complete');
}

async function getTokenDecimals(tokenContract) {
  try {
    return await tokenContract.decimals();
  } catch {
    return 18;
  }
}

async function fetchBalances(wallet, usdt, wbnb) {
  const [usdtBal, wbnbBal] = await Promise.all([
    usdt.balanceOf(wallet.address),
    wbnb.balanceOf(wallet.address)
  ]);

  return { usdt: usdtBal, wbnb: wbnbBal };
}

async function performAutoSwap({ provider, wallet, router, usdt, wbnb }, log = console.log) {
  const [usdtDecimals, wbnbDecimals] = await Promise.all([
    getTokenDecimals(usdt),
    getTokenDecimals(wbnb)
  ]);

  const minUsdt = ethers.utils.parseUnits(MIN_USDT_RAW, usdtDecimals);
  const minWbnb = ethers.utils.parseUnits(MIN_WBNB_RAW, wbnbDecimals);

  log(`👤 Wallet: ${wallet.address}`);
  log(`🎯 Minimum targets → USDT: ${ethers.utils.formatUnits(minUsdt, usdtDecimals)}, WBNB: ${ethers.utils.formatUnits(minWbnb, wbnbDecimals)}\n`);

  const balances = await fetchBalances(wallet, usdt, wbnb);

  log('📊 Current balances:');
  log(`   USDT: ${ethers.utils.formatUnits(balances.usdt, usdtDecimals)}`);
  log(`   WBNB: ${ethers.utils.formatUnits(balances.wbnb, wbnbDecimals)}\n`);

  const actions = [];

  if (balances.wbnb.lt(minWbnb)) {
    const deficit = minWbnb.sub(balances.wbnb);
    actions.push({
      type: 'USDT_TO_WBNB',
      deficit
    });
  }

  if (balances.usdt.lt(minUsdt)) {
    const deficit = minUsdt.sub(balances.usdt);
    actions.push({
      type: 'WBNB_TO_USDT',
      deficit
    });
  }

  if (!actions.length) {
    log('✅ Balances already meet the minimum thresholds. No swaps needed.');
    return { balances, swapsPerformed: false };
  }

  for (const action of actions) {
    if (action.type === 'USDT_TO_WBNB') {
      log('🔄 Need more WBNB. Swapping USDT → WBNB...');
      const amountOut = applySlippage(action.deficit, SLIPPAGE_BPS, 'down');
      const path = [USDT_ADDRESS, WBNB_ADDRESS];

      const amountsIn = await router.getAmountsIn(amountOut, path);
      const amountInRequired = amountsIn[0];
      const amountInMax = applySlippage(amountInRequired, SLIPPAGE_BPS, 'up');

      if (balances.usdt.lt(amountInMax)) {
        log('⚠️  Not enough USDT to cover the swap. Skipping.');
        continue;
      }

      await ensureAllowance(usdt, wallet.address, ROUTER_ADDRESS, amountInMax, log);

      const deadline = Math.floor(Date.now() / 1000) + DEADLINE_BUFFER_SECONDS;
      const tx = await router.swapTokensForExactTokens(
        amountOut,
        amountInMax,
        path,
        wallet.address,
        deadline,
        { gasLimit: 350000 }
      );
      log(`   ➡️  Swap tx sent: ${tx.hash}`);
      await tx.wait();
      log('✅ WBNB swap complete\n');
    } else if (action.type === 'WBNB_TO_USDT') {
      log('🔄 Need more USDT. Swapping WBNB → USDT...');
      const amountOut = applySlippage(action.deficit, SLIPPAGE_BPS, 'down');
      const path = [WBNB_ADDRESS, USDT_ADDRESS];

      const amountsIn = await router.getAmountsIn(amountOut, path);
      const amountInRequired = amountsIn[0];
      const amountInMax = applySlippage(amountInRequired, SLIPPAGE_BPS, 'up');

      if (balances.wbnb.lt(amountInMax)) {
        log('⚠️  Not enough WBNB to cover the swap. Skipping.');
        continue;
      }

      await ensureAllowance(wbnb, wallet.address, ROUTER_ADDRESS, amountInMax, log);

      const deadline = Math.floor(Date.now() / 1000) + DEADLINE_BUFFER_SECONDS;
      const tx = await router.swapTokensForExactTokens(
        amountOut,
        amountInMax,
        path,
        wallet.address,
        deadline,
        { gasLimit: 350000 }
      );
      log(`   ➡️  Swap tx sent: ${tx.hash}`);
      await tx.wait();
      log('✅ USDT swap complete\n');
    }
  }

  const finalBalances = await fetchBalances(wallet, usdt, wbnb);
  log('📊 Final balances:');
  log(`   USDT: ${ethers.utils.formatUnits(finalBalances.usdt, usdtDecimals)}`);
  log(`   WBNB: ${ethers.utils.formatUnits(finalBalances.wbnb, wbnbDecimals)}`);

  const usdtOk = finalBalances.usdt.gte(MIN_USDT);
  const wbnbOk = finalBalances.wbnb.gte(MIN_WBNB);

  if (usdtOk && wbnbOk) {
    log('\n🎉 Minimum token balances satisfied.');
  } else {
    log('\n⚠️  Still below required minimums. Please add more liquidity manually.');
  }

  return { balances: finalBalances, swapsPerformed: true, usdtOk, wbnbOk };
}

async function main() {
  const providerUrl = process.env.PROVIDER_URL;
  const privateKey = process.env.PRIVATE_KEY;

  if (!providerUrl) throw new Error('PROVIDER_URL missing from .env');
  if (!privateKey) throw new Error('PRIVATE_KEY missing from .env');

  const provider = new ethers.providers.JsonRpcProvider(providerUrl);
  const wallet = new ethers.Wallet(privateKey, provider);

  const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, wallet);
  const usdt = new ethers.Contract(USDT_ADDRESS, ERC20_ABI, wallet);
  const wbnb = new ethers.Contract(WBNB_ADDRESS, ERC20_ABI, wallet);

  await performAutoSwap({ provider, wallet, router, usdt, wbnb });
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ Swap automation failed:', error.message || error);
    process.exit(1);
  });
}

module.exports = {
  performAutoSwap,
  ROUTER_ADDRESS,
  ROUTER_ABI,
  ERC20_ABI,
  USDT_ADDRESS,
  WBNB_ADDRESS
};
