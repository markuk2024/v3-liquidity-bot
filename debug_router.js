require('dotenv').config();
const { ethers } = require('ethers');

// Test the most basic router call
async function debugRouter() {
  console.log('🔧 Debugging Router Call\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`Wallet: ${wallet.address}`);
  console.log(`Router: 0x10ED43C718714eb63d5aA57B78B54704E256024E\n`);

  // First, test if we can read from router
  const router = new ethers.Contract(
    "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    ["function factory() external pure returns (address)"],
    provider
  );

  try {
    console.log('Testing router read...');
    const factory = await router.factory();
    console.log(`✅ Router factory: ${factory}\n`);
  } catch (error) {
    console.error('❌ Router read failed:', error.message);
    return;
  }

  // Test with signer
  const routerWithSigner = new ethers.Contract(
    "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    [
      "function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) external returns (uint amountA, uint amountB, uint liquidity)"
    ],
    wallet
  );

  // Check current balances
  const wbnbContract = new ethers.Contract(
    "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    ["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"],
    provider
  );

  const usdtContract = new ethers.Contract(
    "0x55d398326f99059fF775485246999027B3197955",
    ["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"],
    provider
  );

  console.log('Checking balances and allowances...');
  const [wbnbBal, usdtBal] = await Promise.all([
    wbnbContract.balanceOf(wallet.address),
    usdtContract.balanceOf(wallet.address)
  ]);

  console.log(`WBNB: ${ethers.utils.formatEther(wbnbBal)}`);
  console.log(`USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

  // Check router allowances
  const [wbnbAllowance, usdtAllowance] = await Promise.all([
    wbnbContract.allowance(wallet.address, "0x10ED43C718714eb63d5aA57B78B54704E256024E"),
    usdtContract.allowance(wallet.address, "0x10ED43C718714eb63d5aA57B78B54704E256024E")
  ]);

  console.log('Router allowances:');
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbAllowance)}`);
  console.log(`USDT: ${ethers.utils.formatUnits(usdtAllowance, 18)}\n`);

  if (parseFloat(ethers.utils.formatEther(wbnbAllowance)) === 0 ||
      parseFloat(ethers.utils.formatUnits(usdtAllowance, 18)) === 0) {
    console.log('❌ Router has no allowance - need to approve tokens first');
    return;
  }

  // Try the smallest possible amounts
  const tinyWBNB = ethers.utils.parseEther("0.0001");
  const tinyUSDT = ethers.utils.parseUnits("0.01", 18);

  console.log('🧪 Testing with tiny amounts:');
  console.log(`WBNB: ${ethers.utils.formatEther(tinyWBNB)}`);
  console.log(`USDT: ${ethers.utils.formatUnits(tinyUSDT, 18)}\n`);

  if (wbnbBal.lt(tinyWBNB) || usdtBal.lt(tinyUSDT)) {
    console.log('❌ Even tiny amounts exceed balance');
    return;
  }

  console.log('🚀 Attempting addLiquidity call...');

  try {
    const deadline = Math.floor(Date.now() / 1000) + 300;

    const tx = await routerWithSigner.addLiquidity(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      tinyWBNB,
      tinyUSDT,
      0, // amountAMin
      0, // amountBMin
      wallet.address,
      deadline,
      {
        gasLimit: 500000,
        gasPrice: await provider.getGasPrice()
      }
    );

    console.log(`✅ Transaction sent: ${tx.hash}`);
    console.log('⏳ Waiting for confirmation...');

    const receipt = await tx.wait();
    console.log(`🎉 SUCCESS! Block: ${receipt.blockNumber}`);

  } catch (error) {
    console.error('❌ Transaction failed:', error.message);

    if (error.error && error.error.message) {
      console.error('Error details:', error.error.message);
    }

    if (error.transaction) {
      console.error('Failed tx hash:', error.transaction.hash);
    }
  }
}

debugRouter();
