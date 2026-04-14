require('dotenv').config();
const { ethers } = require('ethers');

// PancakeSwap V2 Router
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";

const ROUTER_ABI = [
  "function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) external returns (uint amountA, uint amountB, uint liquidity)"
];

const ERC20_ABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function allowance(address owner, address spender) external view returns (uint256)",
  "function balanceOf(address) external view returns (uint256)"
];

async function approveAndAddLiquidity() {
  console.log('🔓 Approving tokens and adding V2 liquidity...\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`Wallet: ${wallet.address}`);
  console.log(`Router: ${ROUTER_ADDRESS}\n`);

  // Token contracts
  const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ERC20_ABI, wallet);
  const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ERC20_ABI, wallet);
  const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, wallet);

  try {
    // Check current balances
    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    console.log('💰 Current balances:');
    console.log(`  WBNB: ${ethers.utils.formatEther(wbnbBal)}`);
    console.log(`  USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

    // Step 1: Approve WBNB
    console.log('🔓 Step 1: Approving WBNB for router...');
    const wbnbApproval = await wbnbContract.approve(ROUTER_ADDRESS, ethers.constants.MaxUint256);
    console.log(`✅ WBNB approval tx: ${wbnbApproval.hash}`);
    await wbnbApproval.wait();
    console.log('🎉 WBNB approved!\n');

    // Step 2: Approve USDT
    console.log('🔓 Step 2: Approving USDT for router...');
    const usdtApproval = await usdtContract.approve(ROUTER_ADDRESS, ethers.constants.MaxUint256);
    console.log(`✅ USDT approval tx: ${usdtApproval.hash}`);
    await usdtApproval.wait();
    console.log('🎉 USDT approved!\n');

    // Step 3: Add liquidity
    console.log('🏊 Step 3: Adding liquidity...');

    // Use reasonable amounts
    const addWBNB = Math.min(parseFloat(ethers.utils.formatEther(wbnbBal)), 0.01);
    const addUSDT = Math.min(parseFloat(ethers.utils.formatUnits(usdtBal, 18)), 10);

    console.log(`Adding: ${addWBNB} WBNB + ${addUSDT} USDT`);

    const wbnbWei = ethers.utils.parseEther(addWBNB.toString());
    const usdtWei = ethers.utils.parseUnits(addUSDT.toString(), 18);
    const deadline = Math.floor(Date.now() / 1000) + 300;

    const tx = await router.addLiquidity(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      wbnbWei,
      usdtWei,
      0, // amountAMin (no slippage protection)
      0, // amountBMin
      wallet.address,
      deadline,
      { gasLimit: 500000 }
    );

    console.log(`✅ Liquidity tx submitted: ${tx.hash}`);
    console.log('⏳ Waiting for confirmation...');

    const receipt = await tx.wait();

    console.log(`🎉 SUCCESS! Liquidity added at block ${receipt.blockNumber}`);

    // Get LP token info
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

    console.log('\n🏷️  Liquidity Position Details:');
    console.log(`LP Tokens: ${ethers.utils.formatEther(lpBalance)}`);
    console.log(`Pool Share: ${(parseFloat(lpBalance) / parseFloat(totalSupply) * 100).toFixed(6)}%`);
    console.log(`Pair: USDT/WBNB (PancakeSwap V2)`);
    console.log(`🎯 SUCCESS: Automated liquidity provision complete!`);

  } catch (error) {
    console.error('❌ Failed:', error.message);
    if (error.transaction) {
      console.error('Failed tx:', error.transaction.hash);
    }
  }
}

approveAndAddLiquidity();
