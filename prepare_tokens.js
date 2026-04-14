require('dotenv').config();
const { ethers } = require('ethers');

// --- PancakeSwap Addresses on BSC ---
const PANCAKE_ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const WETH_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"; // WBNB on BSC
const USDT_ADDRESS = "0x55d398326f99059fF775485246999027B3197955";

// --- PancakeSwap Router ABI (minimal) ---
const PANCAKE_ROUTER_ABI = [
  "function swapExactETHForTokens(uint amountOutMin, address[] calldata path, address to, uint deadline) external payable returns (uint[] memory amounts)",
  "function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
  "function getAmountsOut(uint amountIn, address[] memory path) public view returns (uint[] memory amounts)"
];

// --- WETH ABI ---
const WETH_ABI = [
  "function deposit() external payable",
  "function withdraw(uint wad) external",
  "function balanceOf(address) external view returns (uint256)",
  "function approve(address spender, uint256 amount) external returns (bool)"
];

async function prepareTokens() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const router = new ethers.Contract(PANCAKE_ROUTER, PANCAKE_ROUTER_ABI, wallet);

  console.log('🔄 Preparing tokens for liquidity minting...\n');
  console.log('Wallet:', wallet.address);

  try {
    // Step 1: Check current balances
    console.log('📊 Current Balances:');
    const ethBalance = await provider.getBalance(wallet.address);
    console.log(`- Native ETH: ${ethers.utils.formatEther(ethBalance)}`);

    const weth = new ethers.Contract(WETH_ADDRESS, WETH_ABI, wallet);
    const usdt = new ethers.Contract(USDT_ADDRESS, ["function balanceOf(address) view returns (uint256)"], wallet);

    const [wethBal, usdtBal] = await Promise.all([
      weth.balanceOf(wallet.address),
      usdt.balanceOf(wallet.address)
    ]);

    console.log(`- WETH: ${ethers.utils.formatEther(wethBal)}`);
    console.log(`- USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

    // Step 2: Wrap ETH to WETH
    const wrapAmount = ethers.utils.parseEther("0.05"); // Wrap 0.05 ETH for safety
    if (ethBalance.lt(wrapAmount.add(ethers.utils.parseEther("0.01")))) {
      throw new Error("Not enough ETH for wrapping + gas");
    }

    console.log('🔄 Step 1: Wrapping ETH to WETH...');
    const wrapTx = await weth.deposit({ value: wrapAmount, gasLimit: 100000 });
    await wrapTx.wait();
    console.log(`✅ Wrapped ${ethers.utils.formatEther(wrapAmount)} ETH to WETH`);
    console.log(`   Tx: ${wrapTx.hash}\n`);

    // Step 3: Swap WETH for USDT
    const swapAmount = ethers.utils.parseEther("0.04"); // Use 0.04 WETH to swap
    console.log('🔄 Step 2: Swapping WETH for USDT...');

    // Get expected output amount
    const path = [WETH_ADDRESS, USDT_ADDRESS];
    const amounts = await router.getAmountsOut(swapAmount, path);
    const expectedUSDT = amounts[1];
    const minUSDT = expectedUSDT.mul(95).div(100); // 5% slippage

    console.log(`   Expected USDT: ${ethers.utils.formatUnits(expectedUSDT, 18)}`);
    console.log(`   Min USDT (5% slippage): ${ethers.utils.formatUnits(minUSDT, 18)}`);

    // Approve WETH for router
    const approveTx = await weth.approve(PANCAKE_ROUTER, swapAmount);
    await approveTx.wait();

    // Execute swap
    const deadline = Math.floor(Date.now() / 1000) + 300; // 5 minutes
    const swapTx = await router.swapExactTokensForTokens(
      swapAmount,
      minUSDT,
      path,
      wallet.address,
      deadline,
      { gasLimit: 200000 }
    );

    const receipt = await swapTx.wait();
    console.log(`✅ Swapped WETH for USDT`);
    console.log(`   Tx: ${swapTx.hash}\n`);

    // Step 4: Final balance check
    console.log('📊 Final Balances:');
    const [finalWethBal, finalUsdtBal] = await Promise.all([
      weth.balanceOf(wallet.address),
      usdt.balanceOf(wallet.address)
    ]);

    console.log(`- WETH: ${ethers.utils.formatEther(finalWethBal)}`);
    console.log(`- USDT: ${ethers.utils.formatUnits(finalUsdtBal, 18)}\n`);

    // Check if we have enough for minting
    const requiredWeth = ethers.utils.parseEther("0.1");
    const requiredUsdt = ethers.utils.parseUnits("200", 18);

    const hasEnoughWeth = finalWethBal.gte(requiredWeth);
    const hasEnoughUsdt = finalUsdtBal.gte(requiredUsdt);

    console.log('🎯 Mint Requirements Check:');
    console.log(`- WETH needed: ${ethers.utils.formatEther(requiredWeth)} (Have: ${hasEnoughWeth ? '✅' : '❌'} ${ethers.utils.formatEther(finalWethBal)})`);
    console.log(`- USDT needed: ${ethers.utils.formatUnits(requiredUsdt, 18)} (Have: ${hasEnoughUsdt ? '✅' : '❌'} ${ethers.utils.formatUnits(finalUsdtBal, 18)})`);

    if (hasEnoughWeth && hasEnoughUsdt) {
      console.log('\n🎉 Ready for minting! Run: node mint_full_range.js');
    } else {
      console.log('\n⚠️  Still need more tokens. Consider manual swaps on PancakeSwap.');
    }

  } catch (error) {
    console.error('❌ Error preparing tokens:', error.message);
    if (error.transaction) {
      console.log('Failed transaction:', error.transaction.hash);
    }
  }
}

prepareTokens();
