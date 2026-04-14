require('dotenv').config();
const { ethers } = require('ethers');

const POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const POOL_ADDRESS = "0xBe141893E4c6AD9272e8C04BAB7E6a10604501a5";
const TOKEN0_ADDRESS = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8";
const TOKEN1_ADDRESS = "0x55d398326f99059fF775485246999027B3197955";

const POSITION_MANAGER_ABI = [
  "function mint((address pool, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline)) external returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
];

async function testMintGas() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const positionManager = new ethers.Contract(POSITION_MANAGER, POSITION_MANAGER_ABI, wallet);

  console.log('🧪 Testing Mint Gas Estimation...\n');

  try {
    // Check WETH balance using correct contract
    const wethContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", 
      ["function balanceOf(address) view returns (uint256)"], provider);
    const wethBal = await wethContract.balanceOf(wallet.address);
    console.log(`WETH Balance: ${ethers.utils.formatEther(wethBal)}`);

    if (wethBal.lt(ethers.utils.parseEther("0.001"))) {
      console.log('❌ No WETH available. Need to wrap more ETH first.');
      return;
    }

    // Test with very small amounts
    const testAmounts = [
      { weth: "0.001", usdt: "2" },  // Very small test
      { weth: "0.005", usdt: "10" }, // Medium test
    ];

    for (const amounts of testAmounts) {
      console.log(`\n🧪 Testing: ${amounts.weth} WETH + ${amounts.usdt} USDT`);

      const amount0Desired = ethers.utils.parseUnits(amounts.weth, 18);
      const amount1Desired = ethers.utils.parseUnits(amounts.usdt, 18);

      if (wethBal.lt(amount0Desired)) {
        console.log(`❌ Insufficient WETH for ${amounts.weth} test`);
        continue;
      }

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
        console.log('Estimating gas...');
        const gasEstimate = await positionManager.estimateGas.mint(mintParams);
        console.log(`✅ Gas estimate successful: ${gasEstimate.toString()}`);

        // Try to execute with higher gas limit
        const feeData = await provider.getFeeData();
        const tx = await positionManager.mint(mintParams, {
          gasLimit: gasEstimate.mul(150).div(100), // 50% buffer
          gasPrice: feeData.gasPrice
        });

        console.log(`Transaction sent: ${tx.hash}`);
        const receipt = await tx.wait();
        console.log(`🎉 SUCCESS! Block: ${receipt.blockNumber}`);
        return; // Exit on first success

      } catch (error) {
        console.log(`❌ Failed: ${error.message}`);
        if (error.data) {
          console.log(`Error data: ${error.data}`);
        }
      }
    }

  } catch (error) {
    console.error('❌ Test error:', error.message);
  }
}

testMintGas();
