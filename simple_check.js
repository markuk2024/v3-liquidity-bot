require('dotenv').config();
const { ethers } = require('ethers');

async function simpleBalanceCheck() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log('Wallet:', wallet.address);

  try {
    // Check ETH balance
    const ethBalance = await provider.getBalance(wallet.address);
    console.log('ETH Balance:', ethers.utils.formatEther(ethBalance));

    // Check WETH balance directly
    const wethContract = new ethers.Contract(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );

    const wethBalance = await wethContract.balanceOf(wallet.address);
    console.log('WETH Balance:', ethers.utils.formatEther(wethBalance));

    // Check USDT balance directly
    const usdtContract = new ethers.Contract(
      "0x55d398326f99059fF775485246999027B3197955",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );

    const usdtBalance = await usdtContract.balanceOf(wallet.address);
    console.log('USDT Balance:', ethers.utils.formatUnits(usdtBalance, 18));

  } catch (error) {
    console.error('Error:', error.message);
  }
}

simpleBalanceCheck();
