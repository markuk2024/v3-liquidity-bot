require('dotenv').config();
const { ethers } = require('ethers');

async function checkBalances() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log('Wallet Address:', wallet.address);

  try {
    const ethBal = await provider.getBalance(wallet.address);
    console.log('ETH Balance:', ethers.utils.formatEther(ethBal));

    // Check token balances
    const token0 = new ethers.Contract("0x2170Ed0880ac9A755fd29B2688956BD959F933F8",
      ["function balanceOf(address) view returns (uint256)"], wallet);
    const token1 = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955",
      ["function balanceOf(address) view returns (uint256)"], wallet);

    const [token0Bal, token1Bal] = await Promise.all([
      token0.balanceOf(wallet.address),
      token1.balanceOf(wallet.address)
    ]);

    console.log('ETH Token Balance:', ethers.utils.formatEther(token0Bal));
    console.log('USDT Balance:', ethers.utils.formatUnits(token1Bal, 18));

    // Check allowances
    const allowance0 = await token0.allowance(wallet.address, "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364");
    const allowance1 = await token1.allowance(wallet.address, "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364");

    console.log('ETH Allowance:', ethers.utils.formatEther(allowance0));
    console.log('USDT Allowance:', ethers.utils.formatUnits(allowance1, 18));

  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkBalances();
