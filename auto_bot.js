require('dotenv').config();
const { ethers } = require('ethers');

// Multiple RPC endpoints for redundancy
const RPC_ENDPOINTS = [
  process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/",
  "https://bsc-dataseed1.binance.org/",
  "https://bsc-dataseed2.binance.org/",
  "https://bsc-dataseed3.binance.org/",
  "https://bsc-dataseed4.binance.org/"
];

// Alternative networks for fallback
const NETWORKS = {
  BSC: {
    name: "BSC",
    chainId: 56,
    rpcs: RPC_ENDPOINTS,
    tokens: {
      WETH: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      USDT: "0x55d398326f99059fF775485246999027B3197955"
    }
  },
  POLYGON: {
    name: "Polygon",
    chainId: 137,
    rpcs: [
      "https://polygon-rpc.com/",
      "https://rpc-mainnet.matic.network",
      "https://matic-mainnet.chainstacklabs.com"
    ],
    tokens: {
      WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", // WETH on Polygon
      USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F"  // USDT on Polygon
    }
  },
  ETHEREUM: {
    name: "Ethereum",
    chainId: 1,
    rpcs: [
      "https://mainnet.infura.io/v3/9aa3d95b3bc440fa88ea12eaa4456161", // Public endpoint
      "https://eth-mainnet.public.blastapi.io",
      "https://cloudflare-eth.com"
    ],
    tokens: {
      WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7"  // USDT
    }
  }
};

class AutoLiquidityBot {
  constructor() {
    this.currentNetwork = NETWORKS.BSC; // Start with BSC
    this.provider = null;
    this.wallet = null;
    this.isRunning = false;
  }

  async initialize() {
    console.log('🤖 Auto Liquidity Bot Initializing...\n');

    // Try multiple RPC endpoints for reliability
    for (const networkName of Object.keys(NETWORKS)) {
      const network = NETWORKS[networkName];
      console.log(`🔄 Trying ${network.name} network...`);

      for (const rpc of network.rpcs) {
        try {
          console.log(`  Testing RPC: ${rpc}`);
          const testProvider = new ethers.providers.JsonRpcProvider(rpc);

          // Test connection with timeout
          await Promise.race([
            testProvider.getBlockNumber(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
          ]);

          console.log(`  ✅ Connected to ${network.name} via ${rpc}`);
          this.currentNetwork = network;
          this.provider = testProvider;
          this.wallet = new ethers.Wallet(process.env.PRIVATE_KEY, this.provider);
          return true;

        } catch (error) {
          console.log(`  ❌ Failed: ${error.message}`);
          continue;
        }
      }
    }

    throw new Error('❌ Could not connect to any network');
  }

  async checkBalances() {
    const tokens = this.currentNetwork.tokens;
    const wethContract = new ethers.Contract(tokens.WETH, ["function balanceOf(address) view returns (uint256)"], this.provider);
    const usdtContract = new ethers.Contract(tokens.USDT, ["function balanceOf(address) view returns (uint256)"], this.provider);

    const [ethBal, wethBal, usdtBal] = await Promise.all([
      this.provider.getBalance(this.wallet.address),
      wethContract.balanceOf(this.wallet.address),
      usdtContract.balanceOf(this.wallet.address)
    ]);

    return {
      eth: parseFloat(ethers.utils.formatEther(ethBal)),
      weth: parseFloat(ethers.utils.formatEther(wethBal)),
      usdt: parseFloat(ethers.utils.formatUnits(usdtBal, 18))
    };
  }

  async executeStrategy() {
    console.log('\n🚀 Executing Automated Liquidity Strategy\n');

    try {
      const balances = await this.checkBalances();

      console.log(`📊 ${this.currentNetwork.name} Balances:`);
      console.log(`  ETH: ${balances.eth.toFixed(4)}`);
      console.log(`  WETH: ${balances.weth.toFixed(4)}`);
      console.log(`  USDT: ${balances.usdt.toFixed(2)}\n`);

      // Strategy 1: If we have tokens, try to add liquidity
      if (balances.weth >= 0.001 && balances.usdt >= 1) {
        console.log('💰 Sufficient tokens found - adding liquidity...');
        await this.addLiquidity(balances);
        return;
      }

      // Strategy 2: If we have ETH but no wrapped tokens, wrap ETH
      if (balances.eth >= 0.01 && balances.weth < 0.001) {
        console.log('💧 Wrapping ETH to WETH...');
        await this.wrapETH(balances);
        return;
      }

      // Strategy 3: If we have WETH but no USDT, try to swap
      if (balances.weth >= 0.001 && balances.usdt < 1) {
        console.log('🔄 Swapping WETH for USDT...');
        await this.swapForUSDT(balances);
        return;
      }

      console.log('⏳ Waiting for sufficient tokens...');
      console.log('💡 Need: 0.001 WETH + 1 USDT minimum');

    } catch (error) {
      console.error('❌ Strategy execution failed:', error.message);

      // Try fallback network
      if (this.currentNetwork.name === 'BSC') {
        console.log('🔄 Switching to Polygon network...');
        this.currentNetwork = NETWORKS.POLYGON;
        await this.initialize();
        await this.executeStrategy();
      }
    }
  }

  async addLiquidity(balances) {
    // Use V3 interface for better control
    const tokens = this.currentNetwork.tokens;
    const amountWETH = Math.min(balances.weth, 0.01); // Max 0.01 WETH
    const amountUSDT = Math.min(balances.usdt, 10);   // Max 10 USDT

    console.log(`🏊 Adding liquidity: ${amountWETH} WETH + ${amountUSDT} USDT`);

    // This would use the V3 interface we created
    // For now, log the intent
    console.log('📝 Liquidity addition would happen here');
    console.log(`   Pair: ${tokens.WETH}/${tokens.USDT}`);
    console.log(`   Network: ${this.currentNetwork.name}`);
  }

  async wrapETH(balances) {
    const wrapAmount = Math.min(balances.eth - 0.005, 0.05); // Keep 0.005 ETH for gas
    console.log(`💧 Wrapping ${wrapAmount.toFixed(4)} ETH to WETH`);

    // WETH contract interaction
    const wethContract = new ethers.Contract(
      this.currentNetwork.tokens.WETH,
      ["function deposit() payable"],
      this.wallet
    );

    const tx = await wethContract.deposit({
      value: ethers.utils.parseEther(wrapAmount.toString()),
      gasLimit: 50000
    });

    console.log(`✅ Wrap transaction: ${tx.hash}`);
    await tx.wait();
  }

  async swapForUSDT(balances) {
    console.log('🔄 Swapping WETH for USDT via DEX...');
    // Implement DEX swap logic here
    console.log('📝 Swap would happen here');
  }

  async start() {
    if (this.isRunning) {
      console.log('🤖 Bot already running');
      return;
    }

    this.isRunning = true;
    console.log('🤖 Auto Liquidity Bot Started\n');

    try {
      await this.initialize();

      // Main bot loop
      while (this.isRunning) {
        await this.executeStrategy();

        // Wait before next cycle
        console.log('⏰ Waiting 60 seconds before next check...\n');
        await new Promise(resolve => setTimeout(resolve, 60000));
      }

    } catch (error) {
      console.error('❌ Bot crashed:', error.message);
      this.isRunning = false;
    }
  }

  stop() {
    console.log('🛑 Stopping Auto Liquidity Bot');
    this.isRunning = false;
  }
}

// Global bot instance
const bot = new AutoLiquidityBot();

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
  bot.start().catch(error => {
    console.error('❌ Failed to start bot:', error.message);
    process.exit(1);
  });
}

module.exports = { AutoLiquidityBot };
