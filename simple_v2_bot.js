require('dotenv').config();
const { ethers } = require('ethers');

// PancakeSwap V2 Contracts on BSC
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const FACTORY_ADDRESS = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";

// Token addresses
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const USDT = "0x55d398326f99059fF775485246999027B3197955";

// ABI for PancakeSwap V2
const ROUTER_ABI = [
  "function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) external returns (uint amountA, uint amountB, uint liquidity)",
  "function swapExactETHForTokens(uint amountOutMin, address[] calldata path, address to, uint deadline) external payable returns (uint[] memory amounts)",
  "function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)"
];

const FACTORY_ABI = [
  "function getPair(address tokenA, address tokenB) external view returns (address pair)"
];

const PAIR_ABI = [
  "function balanceOf(address owner) external view returns (uint256)",
  "function totalSupply() external view returns (uint256)",
  "function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)"
];

class SimpleLiquidityBot {
  constructor() {
    this.provider = null;
    this.wallet = null;
    this.router = null;
    this.factory = null;
    this.isRunning = false;
  }

  async initialize() {
    console.log('🤖 Simple V2 Liquidity Bot Initializing...\n');

    // Use reliable RPC endpoint
    const rpcUrl = process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/";
    this.provider = new ethers.providers.JsonRpcProvider(rpcUrl);

    // Test connection
    try {
      await this.provider.getBlockNumber();
      console.log('✅ Connected to BSC network');
    } catch (error) {
      throw new Error(`❌ Network connection failed: ${error.message}`);
    }

    // Setup wallet and contracts
    this.wallet = new ethers.Wallet(process.env.PRIVATE_KEY, this.provider);
    this.router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, this.wallet);
    this.factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, this.provider);

    console.log(`👤 Wallet: ${this.wallet.address}`);
    console.log(`🏭 Router: ${ROUTER_ADDRESS}`);
    console.log(`🏗️  Factory: ${FACTORY_ADDRESS}\n`);

    return true;
  }

  async getBalances() {
    const wbnbContract = new ethers.Contract(WBNB, ["function balanceOf(address) view returns (uint256)"], this.provider);
    const usdtContract = new ethers.Contract(USDT, ["function balanceOf(address) view returns (uint256)"], this.provider);

    const [ethBal, wbnbBal, usdtBal] = await Promise.all([
      this.provider.getBalance(this.wallet.address),
      wbnbContract.balanceOf(this.wallet.address),
      usdtContract.balanceOf(this.wallet.address)
    ]);

    return {
      eth: parseFloat(ethers.utils.formatEther(ethBal)),
      wbnb: parseFloat(ethers.utils.formatEther(wbnbBal)),
      usdt: parseFloat(ethers.utils.formatUnits(usdtBal, 18))
    };
  }

  async wrapETH(amount) {
    console.log(`💧 Wrapping ${amount.toFixed(4)} ETH to WBNB...`);

    const wbnbContract = new ethers.Contract(WBNB, ["function deposit() payable"], this.wallet);
    const tx = await wbnbContract.deposit({
      value: ethers.utils.parseEther(amount.toString()),
      gasLimit: 50000
    });

    console.log(`✅ Wrap TX: ${tx.hash}`);
    await tx.wait();
    console.log('🎉 ETH wrapped to WBNB successfully!\n');
  }

  async swapWBNBForUSDT(amountIn) {
    console.log(`🔄 Swapping ${amountIn.toFixed(4)} WBNB for USDT...`);

    const amountInWei = ethers.utils.parseEther(amountIn.toString());
    const path = [WBNB, USDT];
    const deadline = Math.floor(Date.now() / 1000) + 300;

    // Get expected output (no minimum for simplicity)
    const tx = await this.router.swapExactTokensForTokens(
      amountInWei,
      0, // amountOutMin
      path,
      this.wallet.address,
      deadline,
      { gasLimit: 200000 }
    );

    console.log(`✅ Swap TX: ${tx.hash}`);
    await tx.wait();
    console.log('🎉 WBNB swapped for USDT successfully!\n');
  }

  async addLiquidityV2(amountWBNB, amountUSDT) {
    console.log(`🏊 Adding V2 Liquidity: ${amountWBNB.toFixed(4)} WBNB + ${amountUSDT.toFixed(2)} USDT`);

    const amountWBNBWei = ethers.utils.parseEther(amountWBNB.toString());
    const amountUSDTWei = ethers.utils.parseUnits(amountUSDT.toString(), 18);
    const deadline = Math.floor(Date.now() / 1000) + 300;

    console.log('📝 Calling addLiquidity...');
    const tx = await this.router.addLiquidity(
      WBNB,
      USDT,
      amountWBNBWei,
      amountUSDTWei,
      0, // amountAMin
      0, // amountBMin
      this.wallet.address,
      deadline,
      { gasLimit: 300000 }
    );

    console.log(`✅ Liquidity TX: ${tx.hash}`);
    const receipt = await tx.wait();

    console.log(`🎉 Liquidity added successfully!`);
    console.log(`📊 Block: ${receipt.blockNumber}`);

    // Get LP token amount
    const pairAddress = await this.factory.getPair(WBNB, USDT);
    const pair = new ethers.Contract(pairAddress, PAIR_ABI, this.provider);
    const lpBalance = await pair.balanceOf(this.wallet.address);
    const totalSupply = await pair.totalSupply();
    const [reserve0, reserve1] = await pair.getReserves();

    console.log(`🏷️  LP Tokens: ${ethers.utils.formatEther(lpBalance)}`);
    console.log(`📊 Pool Share: ${(parseFloat(lpBalance) / parseFloat(totalSupply) * 100).toFixed(6)}%`);
    console.log(`💰 Pool TVL: $${(parseFloat(ethers.utils.formatEther(reserve0)) + parseFloat(ethers.utils.formatUnits(reserve1, 18))).toFixed(0)}\n`);

    return receipt;
  }

  async executeStrategy() {
    console.log('🚀 Executing Simple Liquidity Strategy\n');

    try {
      const balances = await this.getBalances();

      console.log('💰 Current Balances:');
      console.log(`  ETH: ${balances.eth.toFixed(4)}`);
      console.log(`  WBNB: ${balances.wbnb.toFixed(4)}`);
      console.log(`  USDT: ${balances.usdt.toFixed(2)}\n`);

      // Strategy: Get tokens and add liquidity
      if (balances.eth >= 0.01 && balances.wbnb < 0.001) {
        // Step 1: Wrap some ETH to WBNB
        const wrapAmount = Math.min(balances.eth - 0.005, 0.01);
        await this.wrapETH(wrapAmount);

        // Refresh balances
        const newBalances = await this.getBalances();
        balances.wbnb = newBalances.wbnb;
      }

      if (balances.wbnb >= 0.001 && balances.usdt < 1) {
        // Step 2: Swap WBNB for USDT
        const swapAmount = Math.min(balances.wbnb, 0.005);
        await this.swapWBNBForUSDT(swapAmount);

        // Refresh balances
        const newBalances = await this.getBalances();
        balances.wbnb = newBalances.wbnb;
        balances.usdt = newBalances.usdt;
      }

      if (balances.wbnb >= 0.001 && balances.usdt >= 1) {
        // Step 3: Add liquidity
        const addWBNB = Math.min(balances.wbnb, 0.01);
        const addUSDT = Math.min(balances.usdt, 10);

        await this.addLiquidityV2(addWBNB, addUSDT);

        console.log('✅ SUCCESS: Liquidity provision complete!');
        return true;
      } else {
        console.log('⏳ Waiting for sufficient tokens...');
        console.log(`   Need: 0.001 WBNB + 1 USDT`);
        console.log(`   Have: ${balances.wbnb.toFixed(4)} WBNB + ${balances.usdt.toFixed(2)} USDT\n`);
        return false;
      }

    } catch (error) {
      console.error('❌ Strategy failed:', error.message);
      console.error('Stack:', error.stack);
      return false;
    }
  }

  async startAutomated() {
    if (this.isRunning) {
      console.log('🤖 Bot already running');
      return;
    }

    this.isRunning = true;
    console.log('🤖 Simple V2 Liquidity Bot Started');
    console.log('🎯 Target: USDT/WBNB pair on PancakeSwap V2');
    console.log('⏰ Checking every 30 seconds...\n');

    try {
      await this.initialize();

      let cycleCount = 0;
      let successCount = 0;

      while (this.isRunning) {
        cycleCount++;

        console.log(`🔄 === Cycle ${cycleCount} ===`);

        const success = await this.executeStrategy();
        if (success) {
          successCount++;
          console.log(`🎉 SUCCESS! (${successCount}/${cycleCount} cycles)`);

          // Optional: Stop after first success for testing
          // this.stop();
          // break;
        }

        if (this.isRunning) {
          console.log('⏰ Waiting 30 seconds...\n');
          await new Promise(resolve => setTimeout(resolve, 30000));
        }
      }

    } catch (error) {
      console.error('❌ Bot crashed:', error.message);
      this.isRunning = false;
    }
  }

  stop() {
    console.log('🛑 Stopping Simple Liquidity Bot');
    this.isRunning = false;
  }
}

// Global bot instance
const bot = new SimpleLiquidityBot();

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Received shutdown signal');
  bot.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Received termination signal');
  bot.stop();
  process.exit(0);
});

// Start the bot
if (require.main === module) {
  bot.startAutomated().catch(error => {
    console.error('❌ Failed to start bot:', error.message);
    process.exit(1);
  });
}

module.exports = { SimpleLiquidityBot };
