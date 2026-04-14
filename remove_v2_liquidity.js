require('dotenv').config();
const { ethers } = require('ethers');

// Remove V2 liquidity and get tokens back
async function removeV2Liquidity() {
  console.log('🔄 Removing V2 Liquidity to Free Up Tokens for V3\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const router = new ethers.Contract(
    "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    [
      "function removeLiquidity(address tokenA, address tokenB, uint liquidity, uint amountAMin, uint amountBMin, address to, uint deadline) external returns (uint amountA, uint amountB)"
    ],
    wallet
  );

  console.log(`Wallet: ${wallet.address}`);

  try {
    // Get pair contract
    const factory = new ethers.Contract(
      "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
      ["function getPair(address, address) view returns (address)"],
      provider
    );

    const pairAddress = await factory.getPair(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"  // WBNB
    );

    if (pairAddress === ethers.constants.AddressZero) {
      console.log('❌ No USDT/WBNB pair found');
      return;
    }

    const pair = new ethers.Contract(
      pairAddress,
      ["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)"],
      provider
    );

    const lpBalance = await pair.balanceOf(wallet.address);
    const lpAmount = ethers.utils.formatEther(lpBalance);

    console.log(`🏷️  Current LP Tokens: ${lpAmount}`);
    console.log(`📍 Pair Address: ${pairAddress}`);

    if (parseFloat(lpAmount) === 0) {
      console.log('ℹ️  No V2 liquidity to remove');
      return;
    }

    // Remove all liquidity
    console.log('🔄 Removing liquidity...');

    const deadline = Math.floor(Date.now() / 1000) + 300;

    const tx = await router.removeLiquidity(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      lpBalance, // All LP tokens
      0, // amountAMin (no minimum for removal)
      0, // amountBMin
      wallet.address,
      deadline,
      { gasLimit: 500000 }
    );

    console.log(`✅ Removal transaction: ${tx.hash}`);
    console.log('⏳ Waiting for confirmation...');

    const receipt = await tx.wait();

    console.log(`🎉 V2 Liquidity removed successfully!`);
    console.log(`📊 Block: ${receipt.blockNumber}`);

    // Check new balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [newWbnbBal, newUsdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    console.log('\n💰 Tokens now available for V3:');
    console.log(`  WBNB: ${ethers.utils.formatEther(newWbnbBal)}`);
    console.log(`  USDT: ${ethers.utils.formatUnits(newUsdtBal, 18)}`);
    console.log('\n🚀 Ready to test V3 concentrated liquidity!');

  } catch (error) {
    console.error('❌ Failed to remove V2 liquidity:', error.message);
  }
}

removeV2Liquidity();
