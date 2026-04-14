require('dotenv').config();
const { ethers } = require('ethers');
const fs = require('fs').promises;
const path = require('path');

// --- Configuration ---
const utils = ethers.utils;
const MAX_RETRIES = 5;
const BASE_DELAY = 3000;
const GAS_BUFFER_PERCENT = 20;
const STATE_FILE = path.join(__dirname, '.mint-state.json');
const MIN_ETH_BALANCE = utils.parseEther("0.004"); // Reduced from 0.01

// --- Recommended Pairs (from AI analysis) ---
const RECOMMENDED_PAIRS = {
  "USDT-WBNB": {
    name: "USDT/WBNB",
    token0: "0x55d398326f99059fF775485246999027B3197955", // USDT
    token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
    pool: "0x36696169C63e42cd08ce11f5deeBbCeBae652050", // V3 Pool from analysis
    tvl: 16000000,
    risk: "Low",
    apy: "~1.8%"
  },
  "BUSD-WBNB": {
    name: "BUSD/WBNB",
    token0: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", // BUSD
    token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
    pool: "0x85FAac652b707FDf6907EF726751087F9E0b6687", // V3 Pool from analysis
    tvl: 5700000,
    risk: "Low",
    apy: "~1.8%"
  },
  "CAKE-WBNB": {
    name: "CAKE/WBNB",
    token0: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", // CAKE
    token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
    pool: "0xAfB2Da14056725E3BA3a30dD846B6BBbd7886c56", // V3 Pool from analysis
    tvl: 4900000,
    risk: "Low",
    apy: "~1.8%"
  }
};

// --- Current Pair (can be changed) ---
let CURRENT_PAIR = RECOMMENDED_PAIRS["USDT-WBNB"]; // Default to best pair

// --- ABIs ---
const POSITION_MANAGER_ABI = [
  "function mint((address pool, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline)) external returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
];

const ERC20_ABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function allowance(address owner, address spender) external view returns (uint256)",
  "function balanceOf(address) external view returns (uint256)",
  "function decimals() external view returns (uint8)"
];

// --- Enhanced Config ---
async function loadConfig() {
  const providerUrl = process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/";
  const privateKey = process.env.PRIVATE_KEY;

  if (!privateKey) throw new Error("PRIVATE_KEY missing from .env");
  if (!privateKey.startsWith("0x") || privateKey.length !== 66) {
    throw new Error("Invalid private key format");
  }

  const provider = new ethers.providers.JsonRpcProvider({
    url: providerUrl,
    throttleLimit: 5,
    throttleInterval: 1000
  });

  return {
    wallet: new ethers.Wallet(privateKey, provider),
    provider
  };
}

// --- AI Pair Selection ---
function selectOptimalPair(userPreference = null) {
  if (userPreference && RECOMMENDED_PAIRS[userPreference]) {
    CURRENT_PAIR = RECOMMENDED_PAIRS[userPreference];
    console.log(`🎯 Selected pair: ${CURRENT_PAIR.name} (${CURRENT_PAIR.risk} risk, ${CURRENT_PAIR.apy} APY)`);
    return CURRENT_PAIR;
  }

  // Auto-select best pair based on TVL and risk
  const bestPair = Object.values(RECOMMENDED_PAIRS)
    .sort((a, b) => b.tvl - a.tvl)[0];

  CURRENT_PAIR = bestPair;
  console.log(`🤖 AI selected optimal pair: ${bestPair.name}`);
  console.log(`   TVL: $${bestPair.tvl.toLocaleString()}`);
  console.log(`   Risk: ${bestPair.risk}`);
  console.log(`   Est. APY: ${bestPair.apy}`);

  return bestPair;
}

// --- Balance Validation ---
async function validateBalances(wallet, pair) {
  const token0 = new ethers.Contract(pair.token0, ERC20_ABI, wallet);
  const token1 = new ethers.Contract(pair.token1, ERC20_ABI, wallet);

  const [ethBal, token0Bal, token1Bal] = await Promise.all([
    wallet.provider.getBalance(wallet.address),
    token0.balanceOf(wallet.address),
    token1.balanceOf(wallet.address)
  ]);

  console.log(`\n📊 Wallet Balances for ${pair.name}:`);
  console.log(`- ETH: ${utils.formatEther(ethBal)}`);
  console.log(`- Token0: ${utils.formatUnits(token0Bal, await token0.decimals())}`);
  console.log(`- Token1: ${utils.formatUnits(token1Bal, await token1.decimals())}\n`);

  if (ethBal.lt(MIN_ETH_BALANCE)) {
    throw new Error(`Insufficient ETH for gas (Need ${utils.formatEther(MIN_ETH_BALANCE.sub(ethBal))} more)`);
  }

  return { ethBal, token0Bal, token1Bal };
}

// --- State Management ---
async function loadState() {
  try {
    const data = await fs.readFile(STATE_FILE);
    return JSON.parse(data);
  } catch {
    return { nonce: null, lastRun: null };
  }
}

async function saveState(state) {
  await fs.writeFile(STATE_FILE, JSON.stringify({
    ...state,
    lastRun: new Date().toISOString()
  }));
}

// --- Enhanced Mint Function ---
async function mintPosition(pair, retries = MAX_RETRIES, delay = BASE_DELAY) {
  try {
    const { wallet } = await loadConfig();
    const state = await loadState();

    // Validate balances and get current amounts
    const balances = await validateBalances(wallet, pair);
    const token0Bal = balances.token0Bal;
    const token1Bal = balances.token1Bal;

    // Get gas price
    const feeData = await wallet.provider.getFeeData();
    const gasPrice = feeData.gasPrice.mul(110).div(100);

    // Setup contracts
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // BSC Uniswap V3 Position Manager
      POSITION_MANAGER_ABI,
      wallet
    );

    // For V2 pairs, we need to use a different approach
    // This is for V3 - for V2 pairs, we'd use the router to add liquidity

    console.log(`🚀 Minting position for ${pair.name}...`);

    // Prepare mint parameters for V3
    const mintParams = {
      pool: pair.pool,
      token0: pair.token0,
      token1: pair.token1,
      fee: 3000, // 0.3%
      tickLower: -887272, // Full range
      tickUpper: 887272,
      amount0Desired: token0Bal.lt(utils.parseUnits("10", 18)) ? token0Bal : utils.parseUnits("10", 18), // Use available or max 10
      amount1Desired: token1Bal.lt(utils.parseUnits("0.01", 18)) ? token1Bal : utils.parseUnits("0.01", 18), // Use available or max 0.01
      amount0Min: 0,
      amount1Min: 0,
      recipient: wallet.address,
      deadline: Math.floor(Date.now() / 1000) + 300
    };

    const estimatedGas = await positionManager.estimateGas.mint(mintParams);
    const tx = await positionManager.mint(mintParams, {
      nonce: state.nonce,
      gasPrice,
      gasLimit: estimatedGas.mul(100 + GAS_BUFFER_PERCENT).div(100)
    });

    await saveState({ nonce: tx.nonce + 1 });

    const receipt = await tx.wait();
    console.log(`✅ Position minted! Tx hash: ${receipt.transactionHash}`);

    // Extract tokenId
    const transferLog = receipt.logs.find(log =>
      log.topics[0] === utils.id("Transfer(address,address,uint256)")
    );
    if (transferLog) {
      const tokenId = utils.BigNumber.from(transferLog.topics[3]).toString();
      console.log(`🎯 NFT Token ID: ${tokenId}`);
    }

    return receipt;

  } catch (error) {
    if (retries > 0 && isRetryable(error)) {
      console.log(`Retrying in ${delay}ms... (${retries} left)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return mintPosition(pair, retries - 1, delay * 2);
    }
    throw error;
  }
}

function isRetryable(error) {
  return error.code === 'SERVER_ERROR' ||
         error.code === 'TIMEOUT' ||
         error.message.includes('revert') ||
         error.message.includes('nonce');
}

// --- Main Execution ---
async function main() {
  try {
    console.log('🤖 AI-Powered Liquidity Minting\n');

    // AI pair selection
    const selectedPair = selectOptimalPair();

    // Execute mint
    await mintPosition(selectedPair);

    console.log('✅ Mint completed successfully');

  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
}

// Export for testing
module.exports = { selectOptimalPair, RECOMMENDED_PAIRS };

// Execute if run directly
if (require.main === module) {
  main();
}
