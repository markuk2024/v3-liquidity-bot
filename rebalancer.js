const { ethers } = require("ethers");
const utils = ethers.utils;
require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');

// Explicitly import each required component
const mintExports = require('./mint_full_range');
const loadConfig = mintExports.loadConfig;
const {
  NONFUNGIBLE_POSITION_MANAGER_ADDRESS,
  POOL_ADDRESS,
  TOKEN0_ADDRESS,
  TOKEN1_ADDRESS,
  FEE,
  AMOUNT0_DESIRED,
  AMOUNT1_DESIRED,
  ERC20_ABI,
  NONFUNGIBLE_POSITION_MANAGER_ABI
} = mintExports;

// --- Constants ---
const CHECK_INTERVAL = 300000; // 5 minutes
const REBALANCE_BUFFER = 0.2; // 20% range buffer
const TICK_RANGE = 600; // ±600 ticks (~5% range)
const STATE_FILE = path.join(__dirname, '.rebalance-state.json');
const MAX_RETRIES = 5;
const GAS_BUFFER_PERCENT = 20;

// Add fixed gas limits for critical operations
const GAS_LIMITS = {
  APPROVE: 100000,
  MINT: 1500000,
  COLLECT: 300000,
  BURN: 200000
};

// --- ABIs ---
const POOL_ABI = [
  "function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"
];

// --- Core Functions ---
async function getCurrentTick(provider) {
  const pool = new ethers.Contract(POOL_ADDRESS, POOL_ABI, provider);
  const { tick } = await pool.slot0();
  return tick;
}

async function ensureTokenApprovals(wallet) {
  const token0 = new ethers.Contract(TOKEN0_ADDRESS, ERC20_ABI, wallet);
  const token1 = new ethers.Contract(TOKEN1_ADDRESS, ERC20_ABI, wallet);

  // Check and approve token0 if needed
  const allowance0 = await token0.allowance(wallet.address, NONFUNGIBLE_POSITION_MANAGER_ADDRESS);
  if (allowance0.lt(AMOUNT0_DESIRED)) {
    console.log("Approving token0...");
    try {
      const tx = await token0.approve(NONFUNGIBLE_POSITION_MANAGER_ADDRESS, AMOUNT0_DESIRED, {
        gasPrice: wallet.provider.getFeeData().gasPrice.mul(110).div(100),
        gasLimit: GAS_LIMITS.APPROVE
      });
      await tx.wait();
    } catch (error) {
      console.error("Approving token0 failed:", error);
      throw error;
    }
  }

  // Check and approve token1 if needed
  const allowance1 = await token1.allowance(wallet.address, NONFUNGIBLE_POSITION_MANAGER_ADDRESS);
  if (allowance1.lt(AMOUNT1_DESIRED)) {
    console.log("Approving token1...");
    try {
      const tx = await token1.approve(NONFUNGIBLE_POSITION_MANAGER_ADDRESS, AMOUNT1_DESIRED, {
        gasPrice: wallet.provider.getFeeData().gasPrice.mul(110).div(100),
        gasLimit: GAS_LIMITS.APPROVE
      });
      await tx.wait();
    } catch (error) {
      console.error("Approving token1 failed:", error);
      throw error;
    }
  }
}

async function collectAllFees(tokenId, wallet) {
  const positionManager = new ethers.Contract(
    NONFUNGIBLE_POSITION_MANAGER_ADDRESS,
    NONFUNGIBLE_POSITION_MANAGER_ABI,
    wallet
  );

  const { tokensOwed0, tokensOwed1 } = await positionManager.positions(tokenId);
  
  if (tokensOwed0 > 0 || tokensOwed1 > 0) {
    console.log(`Collecting fees: ${utils.formatUnits(tokensOwed0, 18)} ETH + ${utils.formatUnits(tokensOwed1, 18)} USDT`);
    
    try {
      const tx = await positionManager.collect({
        tokenId,
        recipient: wallet.address,
        amount0Max: ethers.constants.MaxUint128,
        amount1Max: ethers.constants.MaxUint128
      }, {
        gasPrice: wallet.provider.getFeeData().gasPrice.mul(110).div(100),
        gasLimit: GAS_LIMITS.COLLECT
      });
      
      await tx.wait();
      console.log("Fees collected successfully");
    } catch (error) {
      console.error("Collecting fees failed:", error);
      throw error;
    }
  }
}

async function burnPosition(tokenId, wallet) {
  const positionManager = new ethers.Contract(
    NONFUNGIBLE_POSITION_MANAGER_ADDRESS,
    NONFUNGIBLE_POSITION_MANAGER_ABI,
    wallet
  );
  
  try {
    const tx = await positionManager.burn(tokenId, {
      gasPrice: wallet.provider.getFeeData().gasPrice.mul(110).div(100),
      gasLimit: GAS_LIMITS.BURN
    });
    await tx.wait();
    console.log("Position burned successfully");
  } catch (error) {
    console.error("Burning position failed:", error);
    throw error;
  }
}

async function mintNewPosition(params, wallet) {
  const positionManager = new ethers.Contract(
    NONFUNGIBLE_POSITION_MANAGER_ADDRESS,
    NONFUNGIBLE_POSITION_MANAGER_ABI,
    wallet
  );

  try {
    const feeData = await wallet.provider.getFeeData();
    const tx = await positionManager.mint(params, {
      gasPrice: feeData.gasPrice.mul(110).div(100),
      gasLimit: GAS_LIMITS.MINT
    });
    
    const receipt = await tx.wait();
    console.log(`New position minted! Tx hash: ${receipt.transactionHash}`);
    return receipt;
  } catch (error) {
    console.error("Minting failed:", error);
    throw error;
  }
}

// --- Main Monitor ---
async function startMonitor() {
  const { wallet } = await loadConfig();
  await ensureTokenApprovals(wallet);
  
  while (true) {
    try {
      const currentTick = await getCurrentTick(wallet.provider);
      console.log(`Current tick: ${currentTick}`);
      
      // TODO: Implement position tracking logic
      const activePosition = { tokenId: 123, tickLower: -887272, tickUpper: 887272 };
      
      if (!activePosition) {
        console.log("No active position - running initial mint");
        // TODO: Implement initial mint
      } else {
        console.log(`Active position range: ${activePosition.tickLower} to ${activePosition.tickUpper}`);
        
        // Check if rebalance needed
        const rangeWidth = activePosition.tickUpper - activePosition.tickLower;
        const bufferTicks = rangeWidth * REBALANCE_BUFFER;
        
        if (currentTick <= activePosition.tickLower + bufferTicks || 
            currentTick >= activePosition.tickUpper - bufferTicks) {
          console.log("Rebalancing position...");
          
          // 1. Collect fees
          await collectAllFees(activePosition.tokenId, wallet);
          
          // 2. Calculate new position around current tick
          const newParams = {
            pool: POOL_ADDRESS,
            token0: TOKEN0_ADDRESS,
            token1: TOKEN1_ADDRESS,
            fee: FEE,
            tickLower: currentTick - TICK_RANGE,
            tickUpper: currentTick + TICK_RANGE,
            amount0Desired: AMOUNT0_DESIRED,
            amount1Desired: AMOUNT1_DESIRED,
            amount0Min: 0,
            amount1Min: 0,
            recipient: wallet.address,
            deadline: Math.floor(Date.now() / 1000) + 60 * 20
          };
          
          // 3. Mint new position
          await mintNewPosition(newParams, wallet);
          
          // 4. Burn old position
          await burnPosition(activePosition.tokenId, wallet);
          
          console.log("Rebalance complete!");
        }
      }
    } catch (error) {
      console.error("Monitor error:", error);
    }
    
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL));
  }
}

// Start the monitor
startMonitor().catch(console.error);
