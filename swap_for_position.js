require('dotenv').config();
const { ethers } = require('ethers');

// Swap USDT to WBNB for position creation
async function swapForPosition() {
  console.log('🔄 SWAPPING USDT → WBNB FOR POSITION CREATION\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const routerAddress = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
  const router = new ethers.Contract(
    routerAddress,
    [
      "function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
      "function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"
    ],
    wallet
  );

  const usdtAddress = "0x55d398326f99059fF775485246999027B3197955";
  const wbnbAddress = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

  const usdtContract = new ethers.Contract(usdtAddress, ["function balanceOf(address) view returns (uint256)", "function approve(address, uint256) returns (bool)"], wallet);

  try {
    // Check current balances
    const usdtBalance = await usdtContract.balanceOf(wallet.address);
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBalance, 18));

    console.log('💰 Current USDT Balance:', usdtAmount.toFixed(2));

    // Swap 10% of USDT to WBNB
    const swapAmount = usdtBalance.div(10); // 10% of USDT
    const swapAmountFloat = parseFloat(ethers.utils.formatUnits(swapAmount, 18));

    console.log(`🔄 Swapping ${swapAmountFloat.toFixed(2)} USDT to WBNB...\n`);

    // Get expected output
    const path = [usdtAddress, wbnbAddress];
    const amounts = await router.getAmountsOut(swapAmount, path);
    const expectedWBNB = amounts[1];
    const minWBNB = expectedWBNB.mul(95).div(100); // 5% slippage

    console.log('📊 Swap Details:');
    console.log(`   Input USDT: ${swapAmountFloat.toFixed(2)}`);
    console.log(`   Expected WBNB: ${ethers.utils.formatEther(expectedWBNB)}`);
    console.log(`   Min WBNB (5% slippage): ${ethers.utils.formatEther(minWBNB)}\n`);

    // Approve USDT
    console.log('🔄 Step 1: Approving USDT...');
    const approveTx = await usdtContract.approve(routerAddress, swapAmount);
    await approveTx.wait();
    console.log('✅ USDT approved\n');

    // Execute swap
    console.log('🔄 Step 2: Executing swap...');
    const deadline = Math.floor(Date.now() / 1000) + 300;
    const swapTx = await router.swapExactTokensForTokens(
      swapAmount,
      minWBNB,
      path,
      wallet.address,
      deadline,
      { gasLimit: 250000 }
    );

    const receipt = await swapTx.wait();
    console.log('✅ Swap completed!');
    console.log(`   Tx: ${swapTx.hash}\n`);

    // Check final balances
    const finalUsdtBalance = await usdtContract.balanceOf(wallet.address);
    const wbnbContract = new ethers.Contract(wbnbAddress, ["function balanceOf(address) view returns (uint256)"], provider);
    const finalWbnbBalance = await wbnbContract.balanceOf(wallet.address);

    console.log('📊 Final Balances:');
    console.log(`   USDT: ${ethers.utils.formatUnits(finalUsdtBalance, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(finalWbnbBalance)}\n`);

    const wbnbFloat = parseFloat(ethers.utils.formatEther(finalWbnbBalance));
    const usdtFloat = parseFloat(ethers.utils.formatUnits(finalUsdtBalance, 18));

    if (wbnbFloat >= 0.0001 && usdtFloat >= 0.01) {
      console.log('🎉 Ready for position creation!');
      console.log('node create_optimal_position.js');
    } else {
      console.log('⚠️  Still need more tokens');
    }

  } catch (error) {
    console.error('❌ Swap failed:', error.message);
  }
}

swapForPosition();
