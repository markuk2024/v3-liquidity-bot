require('dotenv').config();
const { ethers } = require('ethers');

async function checkFullBalance() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log('💰 WALLET BALANCE CHECK\n');
  console.log('Address:', wallet.address);

  try {
    // ETH balance
    const ethBal = await provider.getBalance(wallet.address);
    console.log('ETH:', ethers.utils.formatEther(ethBal));

    // WBNB balance  
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      ["function balanceOf(address) view returns (uint256)"], provider);
    const wbnbBal = await wbnbContract.balanceOf(wallet.address);
    console.log('WBNB:', ethers.utils.formatEther(wbnbBal));

    // USDT balance
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955",
      ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtBal = await usdtContract.balanceOf(wallet.address);
    console.log('USDT:', ethers.utils.formatUnits(usdtBal, 18));

    // Estimate total value (WBNB ~$600)
    const wbnbValue = parseFloat(ethers.utils.formatEther(wbnbBal)) * 600;
    const totalValue = parseFloat(ethers.utils.formatUnits(usdtBal, 18)) + wbnbValue;
    console.log('Estimated total: $' + totalValue.toFixed(2));

  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkFullBalance();
