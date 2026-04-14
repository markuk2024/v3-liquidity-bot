require('dotenv').config();
const { ethers } = require('ethers');

// WETH contract address on BSC
const WETH_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

const WETH_ABI = [
  "function deposit() external payable",
  "function balanceOf(address) external view returns (uint256)"
];

async function wrapRemainingETH() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const weth = new ethers.Contract(WETH_ADDRESS, WETH_ABI, wallet);

  console.log('🔄 Wrapping remaining ETH to WETH...\n');
  console.log('Wallet:', wallet.address);

  try {
    // Check current balances
    const ethBalance = await provider.getBalance(wallet.address);
    const wethBalance = await weth.balanceOf(wallet.address);

    console.log('Current Balances:');
    console.log(`- ETH: ${ethers.utils.formatEther(ethBalance)}`);
    console.log(`- WETH: ${ethers.utils.formatEther(wethBalance)}\n`);

    // Calculate how much to wrap (leave some for gas)
    const gasReserve = ethers.utils.parseEther("0.005"); // Keep 0.005 ETH for gas
    const availableForWrap = ethBalance.sub(gasReserve);

    if (availableForWrap.lte(0)) {
      console.log('❌ Not enough ETH available for wrapping');
      return;
    }

    const wrapAmount = ethers.utils.parseEther("0.03"); // Wrap 0.03 ETH
    if (wrapAmount.gt(availableForWrap)) {
      console.log(`⚠️ Adjusting wrap amount to available balance: ${ethers.utils.formatEther(availableForWrap)}`);
    }

    const finalWrapAmount = wrapAmount.gt(availableForWrap) ? availableForWrap : wrapAmount;

    console.log(`Wrapping ${ethers.utils.formatEther(finalWrapAmount)} ETH to WETH...`);

    // Execute wrap
    const tx = await weth.deposit({ value: finalWrapAmount, gasLimit: 50000 });
    console.log(`Transaction submitted: ${tx.hash}`);

    // Wait for confirmation
    const receipt = await tx.wait();
    console.log(`✅ Successfully wrapped! Block: ${receipt.blockNumber}`);

    // Check new balances
    const newEthBalance = await provider.getBalance(wallet.address);
    const newWethBalance = await weth.balanceOf(wallet.address);

    console.log('\n📊 Updated Balances:');
    console.log(`- ETH: ${ethers.utils.formatEther(newEthBalance)}`);
    console.log(`- WETH: ${ethers.utils.formatEther(newWethBalance)}`);

    const totalWrapped = newWethBalance.sub(wethBalance);
    console.log(`\n🎉 Successfully wrapped ${ethers.utils.formatEther(totalWrapped)} ETH to WETH`);

    // Check if we can now mint
    const requiredWeth = ethers.utils.parseUnits("0.01", 18);
    const canMint = newWethBalance.gte(requiredWeth);

    if (canMint) {
      console.log('\n✅ Ready for minting! Run: node mint_full_range.js');
    } else {
      console.log('\n⚠️ Still need more WETH for minting');
    }

  } catch (error) {
    console.error('❌ Error wrapping ETH:', error.message);
    if (error.transaction) {
      console.log('Failed transaction hash:', error.transaction.hash);
    }
  }
}

wrapRemainingETH();
