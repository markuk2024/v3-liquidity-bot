require('dotenv').config();
const { ethers } = require('ethers');

const POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const POOL_ADDRESS = "0xBe141893E4c6AD9272e8C04BAB7E6a10604501a5";
const TOKEN0_ADDRESS = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8"; // WETH
const TOKEN1_ADDRESS = "0x55d398326f99059fF775485246999027B3197955"; // USDT

const POSITION_MANAGER_ABI = [
  "function mint((address pool, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline)) external returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
];

async function diagnoseMint() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const positionManager = new ethers.Contract(POSITION_MANAGER, POSITION_MANAGER_ABI, wallet);

  console.log('🔍 Diagnosing Mint Issues...\n');

  try {
    // Check current token balances
    const token0 = new ethers.Contract(TOKEN0_ADDRESS, ["function balanceOf(address) view returns (uint256)"], wallet);
    const token1 = new ethers.Contract(TOKEN1_ADDRESS, ["function balanceOf(address) view returns (uint256)"], wallet);

    const [wethBal, usdtBal] = await Promise.all([
      token0.balanceOf(wallet.address),
      token1.balanceOf(wallet.address)
    ]);

    console.log('Current Balances:');
    console.log(`- WETH: ${ethers.utils.formatEther(wethBal)}`);
    console.log(`- USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

    // Test different amounts to find minimum viable position
    const testAmounts = [
      { weth: "0.01", usdt: "45" },
      { weth: "0.1", usdt: "200" },
      { weth: "1.0", usdt: "2000" }
    ];

    for (const amounts of testAmounts) {
      console.log(`Testing amounts: ${amounts.weth} WETH + ${amounts.usdt} USDT`);

      const amount0Desired = ethers.utils.parseUnits(amounts.weth, 18);
      const amount1Desired = ethers.utils.parseUnits(amounts.usdt, 18);

      // Check if we have enough tokens
      if (wethBal.lt(amount0Desired) || usdtBal.lt(amount1Desired)) {
        console.log(`❌ Insufficient tokens for this test\n`);
        continue;
      }

      // Prepare mint parameters
      const mintParams = {
        pool: POOL_ADDRESS,
        token0: TOKEN0_ADDRESS,
        token1: TOKEN1_ADDRESS,
        fee: 3000,
        tickLower: -887272,
        tickUpper: 887272,
        amount0Desired,
        amount1Desired,
        amount0Min: 0,
        amount1Min: 0,
        recipient: wallet.address,
        deadline: Math.floor(Date.now() / 1000) + 300
      };

      try {
        // Test gas estimation
        console.log('Estimating gas...');
        const estimatedGas = await positionManager.estimateGas.mint(mintParams);
        console.log(`✅ Gas estimation successful: ${estimatedGas.toString()}\n`);
      } catch (error) {
        console.log(`❌ Gas estimation failed: ${error.message}\n`);
      }
    }

    // Check pool liquidity
    console.log('Pool Analysis:');
    const poolAbi = ["function liquidity() external view returns (uint128)"];
    const pool = new ethers.Contract(POOL_ADDRESS, poolAbi, wallet);
    const poolLiquidity = await pool.liquidity();
    console.log(`Current pool liquidity: ${poolLiquidity.toString()}`);

  } catch (error) {
    console.error('❌ Diagnostic error:', error.message);
  }
}

diagnoseMint();
