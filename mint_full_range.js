const { ethers } = require("ethers");
const utils = ethers.utils;
require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');
const https = require('https');

// --- Constants ---
const MAX_RETRIES = 5;
const BASE_DELAY = 3000;
const GAS_BUFFER_PERCENT = 20;
const STATE_FILE = path.join(__dirname, '.mint-state.json');
const NONFUNGIBLE_POSITION_MANAGER_ADDRESS = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const POOL_ADDRESS = "0xBe141893E4c6AD9272e8C04BAB7E6a10604501a5";
const TOKEN0_ADDRESS = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8"; // ETH
const TOKEN1_ADDRESS = "0x55d398326f99059fF775485246999027B3197955"; // USDT
const TICK_LOWER = -887272;
const TICK_UPPER = 887272;
const FEE = 3000;
const AMOUNT0_DESIRED = utils.parseUnits("0.01", 18);   // WETH (current balance)
const AMOUNT1_DESIRED = utils.parseUnits("45", 18);    // USDT (current balance)
const DEADLINE = Math.floor(Date.now() / 1000) + 60 * 20;

// --- ABIs ---
const NONFUNGIBLE_POSITION_MANAGER_ABI = [
  "function mint((address pool, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline)) external returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
];

const ERC20_ABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function allowance(address owner, address spender) external view returns (uint256)"
];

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

  await new Promise((resolve, reject) => {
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

// --- Enhanced Config Validation ---
async function loadConfig() {
  const providerUrl = process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/";
  const privateKey = process.env.PRIVATE_KEY;
  
  // Validate private key
  if (!privateKey) throw new Error("PRIVATE_KEY missing from .env");
  if (!privateKey.startsWith("0x") || privateKey.length !== 66) {
    throw new Error("Invalid private key format");
  }

  // Initialize with optimized provider
  const provider = new ethers.providers.JsonRpcProvider({
    url: providerUrl,
    throttleLimit: 5,
    throttleInterval: 1000
  });
  
  return {
    providerUrl,
    privateKey,
    wallet: new ethers.Wallet(privateKey, provider)
  };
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
async function mintWithRetry(params, retries = MAX_RETRIES, delay = BASE_DELAY) {
  try {
    const { wallet } = await loadConfig();
    const state = await loadState();
    
    // Get optimized gas price
    const feeData = await wallet.provider.getFeeData();
    const gasPrice = feeData.gasPrice.mul(110).div(100); // +10% buffer
    
    // Execute with retry logic
    const positionManager = new ethers.Contract(
      NONFUNGIBLE_POSITION_MANAGER_ADDRESS, 
      NONFUNGIBLE_POSITION_MANAGER_ABI, 
      wallet
    );
    
    const estimatedGas = await positionManager.estimateGas.mint(params);
    const tx = await positionManager.mint(params, {
      nonce: state.nonce,
      gasPrice,
      gasLimit: estimatedGas.mul(100 + GAS_BUFFER_PERCENT).div(100)
    });
    
    await saveState({ nonce: tx.nonce + 1 });
    return tx;
    
  } catch (error) {
    if (retries > 0 && isRetryable(error)) {
      console.log(`Retrying in ${delay}ms... (${retries} left)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return mintWithRetry(params, retries - 1, delay * 2); // Exponential backoff
    }
    throw error;
  }
}

// --- Main Execution ---
async function main() {
  try {
    console.log("🚀 Starting mint process...");
    
    // Load and validate config
    const { wallet } = await loadConfig();
    
    const positionManager = new ethers.Contract(NONFUNGIBLE_POSITION_MANAGER_ADDRESS, NONFUNGIBLE_POSITION_MANAGER_ABI, wallet);
    const token0 = new ethers.Contract(TOKEN0_ADDRESS, ERC20_ABI, wallet);
    const token1 = new ethers.Contract(TOKEN1_ADDRESS, ERC20_ABI, wallet);

    // Determine token order
    const token0IsLower = TOKEN0_ADDRESS.toLowerCase() < TOKEN1_ADDRESS.toLowerCase();
    const orderedToken0 = token0IsLower ? TOKEN0_ADDRESS : TOKEN1_ADDRESS;
    const orderedToken1 = token0IsLower ? TOKEN1_ADDRESS : TOKEN0_ADDRESS;
    const amount0Desired = token0IsLower ? AMOUNT0_DESIRED : AMOUNT1_DESIRED;
    const amount1Desired = token0IsLower ? AMOUNT1_DESIRED : AMOUNT0_DESIRED;

    // Approve tokens if needed
    const token0Contract = new ethers.Contract(orderedToken0, ERC20_ABI, wallet);
    const token1Contract = new ethers.Contract(orderedToken1, ERC20_ABI, wallet);

    const allowance0 = await token0Contract.allowance(wallet.address, NONFUNGIBLE_POSITION_MANAGER_ADDRESS);
    if (allowance0.lt(amount0Desired)) {
      console.log("Approving token0...");
      await token0Contract.approve(NONFUNGIBLE_POSITION_MANAGER_ADDRESS, amount0Desired);
    }

    const allowance1 = await token1Contract.allowance(wallet.address, NONFUNGIBLE_POSITION_MANAGER_ADDRESS);
    if (allowance1.lt(amount1Desired)) {
      console.log("Approving token1...");
      await token1Contract.approve(NONFUNGIBLE_POSITION_MANAGER_ADDRESS, amount1Desired);
    }

    // Prepare mint parameters
    const mintParams = {
      pool: POOL_ADDRESS,
      token0: orderedToken0,
      token1: orderedToken1,
      fee: FEE,
      tickLower: TICK_LOWER,
      tickUpper: TICK_UPPER,
      amount0Desired,
      amount1Desired,
      amount0Min: 0,
      amount1Min: 0,
      recipient: wallet.address,
      deadline: DEADLINE
    };

    // Execute mint with retry logic
    const tx = await mintWithRetry(mintParams);
    const receipt = await tx.wait();
    console.log(`✅ Position minted! Tx hash: ${receipt.transactionHash}`);

    // Extract tokenId from logs
    const transferLog = receipt.logs.find(log =>
      log.topics[0] === utils.id("Transfer(address,address,uint256)")
    );
    if (transferLog) {
      const tokenId = utils.BigNumber.from(transferLog.topics[3]).toString();
      console.log(`🎯 NFT Token ID: ${tokenId}`);
      // Send Telegram alert about the new mint
      try {
        await sendTelegramAlert(
          `✅ *New V3 position minted*\nTx: [${receipt.transactionHash}](https://bscscan.com/tx/${receipt.transactionHash})\nToken ID: \`${tokenId}\``
        );
      } catch (e) {
        console.warn('Error while sending Telegram alert:', e.message);
      }
    } else {
      console.warn("Token ID not found in logs.");
    }

    console.log("✅ Mint completed successfully");
    process.exit(0);
    
  } catch (error) {
    console.error("❌ Critical error:", error.message);
    process.exit(1);
  }
}

// Execute
main();

// Helper function to check if error is retryable
function isRetryable(error) {
  // Implement your retry logic here
  // For example, you can check the error code or message
  return true; // Replace with your actual logic
}

module.exports = {
  loadConfig,
  NONFUNGIBLE_POSITION_MANAGER_ADDRESS,
  POOL_ADDRESS,
  TOKEN0_ADDRESS,
  TOKEN1_ADDRESS,
  FEE,
  AMOUNT0_DESIRED,
  AMOUNT1_DESIRED,
  ERC20_ABI,
  NONFUNGIBLE_POSITION_MANAGER_ABI
};