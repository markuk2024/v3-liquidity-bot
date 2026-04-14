require('dotenv').config();
const { ethers } = require('ethers');

// PancakeSwap V3 Contracts on BSC
const V3_POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const V3_ROUTER = "0x1b81D678ffb9C0263b24A97847620C99d213eB14";
const V3_QUOTER = "0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997";

// Token addresses
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const USDT = "0x55d398326f99059fF775485246999027B3197955";

// V3 Router ABI (simplified)
const V3_ROUTER_ABI = [
  "function multicall(bytes[] calldata data) external payable returns (bytes[] memory results)",
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) external payable returns (uint256 amountOut)"
];

// Quoter ABI for price queries
const QUOTER_ABI = [
  "function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint160 sqrtPriceLimitX96) external returns (uint256 amountOut, uint160 sqrtPriceX96, uint32 initializedTicksCrossed, uint256 gasEstimate)"
];

// Position Manager ABI for minting
const POSITION_MANAGER_ABI = [
  "function mint((address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) external payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
];

class PancakeV3Interface {
  constructor(provider) {
    this.provider = provider;
    this.router = new ethers.Contract(V3_ROUTER, V3_ROUTER_ABI, null);
    this.quoter = new ethers.Contract(V3_QUOTER, QUOTER_ABI, provider);
    this.positionManager = new ethers.Contract(V3_POSITION_MANAGER, POSITION_MANAGER_ABI, null);
  }

  async getQuote(tokenIn, tokenOut, amountIn, fee = 500) {
    try {
      console.log(`💰 Getting quote: ${ethers.utils.formatUnits(amountIn, 18)} ${tokenIn === WBNB ? 'WBNB' : 'USDT'} → ${tokenOut === WBNB ? 'WBNB' : 'USDT'}`);

      const quote = await this.quoter.quoteExactInputSingle(
        tokenIn,
        tokenOut,
        fee, // 0.05% fee
        amountIn,
        0 // sqrtPriceLimitX96 = 0 means no limit
      );

      const amountOut = quote.amountOut;
      console.log(`✅ Quote: ${ethers.utils.formatUnits(amountOut, 18)} output tokens`);
      return amountOut;

    } catch (error) {
      console.error('❌ Quote failed:', error.message);
      return ethers.BigNumber.from(0);
    }
  }

  async addLiquidityV3(tokenA, tokenB, amountA, amountB, wallet, fee = 500) {
    try {
      console.log('🏊 Adding V3 Liquidity...');

      // Connect contracts to wallet
      const routerWithSigner = this.router.connect(wallet);
      const pmWithSigner = this.positionManager.connect(wallet);

      // Determine token order (must be sorted)
      const [token0, token1, amount0, amount1] = tokenA < tokenB
        ? [tokenA, tokenB, amountA, amountB]
        : [tokenB, tokenA, amountB, amountA];

      console.log(`📊 Adding: ${ethers.utils.formatUnits(amount0, 18)} ${token0 === WBNB ? 'WBNB' : 'USDT'} + ${ethers.utils.formatUnits(amount1, 18)} ${token1 === WBNB ? 'WBNB' : 'USDT'}`);

      // Mint parameters
      const mintParams = {
        token0,
        token1,
        fee, // 0.05%
        tickLower: -887272, // Full range min
        tickUpper: 887272,  // Full range max
        amount0Desired: amount0,
        amount1Desired: amount1,
        amount0Min: 0, // No slippage protection for testing
        amount1Min: 0,
        recipient: wallet.address,
        deadline: Math.floor(Date.now() / 1000) + 300
      };

      console.log('🔄 Estimating gas...');
      const gasEstimate = await pmWithSigner.estimateGas.mint(mintParams);
      console.log(`⛽ Gas estimate: ${gasEstimate.toString()}`);

      console.log('📤 Sending transaction...');
      const tx = await pmWithSigner.mint(mintParams, {
        gasLimit: gasEstimate.mul(120).div(100), // 20% buffer
        gasPrice: (await wallet.provider.getFeeData()).gasPrice
      });

      console.log(`✅ Transaction sent: ${tx.hash}`);

      const receipt = await tx.wait();
      console.log(`🎉 Transaction confirmed in block ${receipt.blockNumber}`);

      // Extract position info
      const transferEvent = receipt.logs.find(log =>
        log.topics[0] === ethers.utils.id("Transfer(address,address,uint256)")
      );

      if (transferEvent) {
        const tokenId = ethers.BigNumber.from(transferEvent.topics[3]).toString();
        console.log(`🏷️ Position NFT ID: ${tokenId}`);

        // Get position details
        const position = await pmWithSigner.positions(tokenId);
        console.log(`💧 Liquidity added: ${position.liquidity.toString()}`);
        console.log(`📍 Tick range: ${position.tickLower} to ${position.tickUpper}`);
      }

      return receipt;

    } catch (error) {
      console.error('❌ Liquidity addition failed:', error.message);
      if (error.data) {
        console.error('Error data:', error.data);
      }
      throw error;
    }
  }

  async getPoolInfo(tokenA, tokenB, fee = 500) {
    // This would need the pool address - simplified for now
    console.log(`📊 Pool: ${tokenA}/${tokenB} (${fee/10000}%)`);
  }
}

// Smart V3 Liquidity Provider
async function smartV3Liquidity() {
  console.log('🚀 Starting Smart PancakeSwap V3 Liquidity Provider...\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const v3 = new PancakeV3Interface(provider);

  console.log('Wallet:', wallet.address);
  console.log('Provider:', process.env.PROVIDER_URL);
  console.log('Position Manager:', V3_POSITION_MANAGER);

  try {
    console.log('\n📊 Checking balances...');

    // Check balances
    const wbnbContract = new ethers.Contract(WBNB, ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract(USDT, ["function balanceOf(address) view returns (uint256)"], provider);

    console.log('Getting WBNB balance...');
    const wbnbBal = await wbnbContract.balanceOf(wallet.address);
    console.log('Getting USDT balance...');
    const usdtBal = await usdtContract.balanceOf(wallet.address);

    console.log('\n💰 Current Balances:');
    console.log(`WBNB: ${ethers.utils.formatEther(wbnbBal)}`);
    console.log(`USDT: ${ethers.utils.formatUnits(usdtBal, 18)}`);

    // Use available balances
    const amountWBNB = wbnbBal.lt(ethers.utils.parseEther("0.01")) ? wbnbBal : ethers.utils.parseEther("0.01");
    const amountUSDT = usdtBal.lt(ethers.utils.parseUnits("10", 18)) ? usdtBal : ethers.utils.parseUnits("10", 18);

    console.log('\n🎯 Will add liquidity:');
    console.log(`${ethers.utils.formatEther(amountWBNB)} WBNB`);
    console.log(`${ethers.utils.formatUnits(amountUSDT, 18)} USDT`);

    if (amountWBNB.lt(ethers.utils.parseEther("0.001")) || amountUSDT.lt(ethers.utils.parseUnits("1", 18))) {
      console.log('❌ Insufficient tokens for meaningful liquidity position');
      console.log('Minimum: 0.001 WBNB and 1 USDT');
      return;
    }

    console.log('\n🏊 Calling addLiquidityV3...');
    // Add liquidity
    const receipt = await v3.addLiquidityV3(WBNB, USDT, amountWBNB, amountUSDT, wallet, 500);

    console.log('\n✅ SUCCESS! Liquidity added!');
    console.log('Transaction:', receipt.transactionHash);

  } catch (error) {
    console.error('\n❌ Smart liquidity failed:', error.message);
    console.error('Stack:', error.stack);
    if (error.transaction) {
      console.error('Failed tx:', error.transaction.hash);
    }
  }
}

smartV3Liquidity();
