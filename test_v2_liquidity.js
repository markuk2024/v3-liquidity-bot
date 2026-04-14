require('dotenv').config();
const { ethers } = require('ethers');

// PancakeSwap V2 Contracts on BSC
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";

const ROUTER_ABI = [
  "function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) external returns (uint amountA, uint amountB, uint liquidity)"
];

async function testV2Liquidity() {
  console.log('🧪 Testing V2 Liquidity Addition\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, wallet);

  console.log(`Wallet: ${wallet.address}`);

  try {
    // Check current balances
    const wbnbContract = new ethers.Contract(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );
    const usdtContract = new ethers.Contract(
      "0x55d398326f99059fF775485246999027B3197955",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    const wbnbAmount = parseFloat(ethers.utils.formatEther(wbnbBal));
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBal, 18));

    console.log(`Current balances:`);
    console.log(`  WBNB: ${wbnbAmount.toFixed(4)}`);
    console.log(`  USDT: ${usdtAmount.toFixed(2)}\n`);

    if (wbnbAmount < 0.001 || usdtAmount < 1) {
      console.log('❌ Insufficient tokens for liquidity');
      console.log(`   Need: 0.001 WBNB + 1 USDT`);
      console.log(`   Have: ${wbnbAmount.toFixed(4)} WBNB + ${usdtAmount.toFixed(2)} USDT`);
      return;
    }

    // Use smaller amounts for testing
    const addWBNB = Math.min(wbnbAmount, 0.005);
    const addUSDT = Math.min(usdtAmount, 5);

    console.log(`🧪 Testing with small amounts:`);
    console.log(`   WBNB: ${addWBNB}`);
    console.log(`   USDT: ${addUSDT}\n`);

    // Convert to wei
    const wbnbWei = ethers.utils.parseEther(addWBNB.toString());
    const usdtWei = ethers.utils.parseUnits(addUSDT.toString(), 18);

    console.log('📝 Preparing addLiquidity call...');

    // Add liquidity
    const deadline = Math.floor(Date.now() / 1000) + 300;

    console.log('🚀 Calling addLiquidity...');
    const tx = await router.addLiquidity(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      wbnbWei,
      usdtWei,
      0, // amountAMin (no slippage protection for test)
      0, // amountBMin
      wallet.address,
      deadline,
      { gasLimit: 300000 }
    );

    console.log(`✅ Transaction submitted: ${tx.hash}`);

    console.log('⏳ Waiting for confirmation...');
    const receipt = await tx.wait();

    console.log(`🎉 SUCCESS! Block: ${receipt.blockNumber}`);

    // Check LP tokens received
    const factory = new ethers.Contract(
      "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
      ["function getPair(address, address) view returns (address)"],
      provider
    );

    const pairAddress = await factory.getPair(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      "0x55d398326f99059fF775485246999027B3197955"
    );

    const pair = new ethers.Contract(
      pairAddress,
      ["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)"],
      provider
    );

    const lpBalance = await pair.balanceOf(wallet.address);
    const totalSupply = await pair.totalSupply();

    console.log(`🏷️  LP Tokens received: ${ethers.utils.formatEther(lpBalance)}`);
    console.log(`📊 Your pool share: ${(parseFloat(lpBalance) / parseFloat(totalSupply) * 100).toFixed(6)}%`);

    console.log('\n✅ TEST SUCCESSFUL! V2 Liquidity addition works!');
    console.log('🎯 Pair minted: USDT/WBNB on PancakeSwap V2');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.transaction) {
      console.error('Failed tx:', error.transaction.hash);
    }
  }
}

testV2Liquidity();
