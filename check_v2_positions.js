require('dotenv').config();
const { ethers } = require('ethers');

// Check PancakeSwap V2 positions
async function checkV2Positions() {
  console.log('🔍 Checking PancakeSwap V2 Positions\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`Wallet: ${wallet.address}\n`);

  // Factory to get pair addresses
  const factory = new ethers.Contract(
    "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
    ["function getPair(address, address) view returns (address)"],
    provider
  );

  // Popular pairs to check
  const pairs = [
    {
      name: "USDT/WBNB",
      token0: "0x55d398326f99059fF775485246999027B3197955", // USDT
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"  // WBNB
    },
    {
      name: "BUSD/WBNB",
      token0: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", // BUSD
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"  // WBNB
    }
  ];

  let totalPositions = 0;

  for (const pair of pairs) {
    try {
      console.log(`🔍 Checking ${pair.name}...`);

      const pairAddress = await factory.getPair(pair.token0, pair.token1);

      if (pairAddress === ethers.constants.AddressZero) {
        console.log(`   ❌ Pair doesn't exist\n`);
        continue;
      }

      const pairContract = new ethers.Contract(
        pairAddress,
        [
          "function balanceOf(address) view returns (uint256)",
          "function totalSupply() view returns (uint256)",
          "function getReserves() view returns (uint112, uint112, uint32)"
        ],
        provider
      );

      const lpBalance = await pairContract.balanceOf(wallet.address);

      if (parseFloat(ethers.utils.formatEther(lpBalance)) > 0) {
        totalPositions++;

        const totalSupply = await pairContract.totalSupply();
        const reserves = await pairContract.getReserves();

        const poolShare = (parseFloat(lpBalance) / parseFloat(totalSupply) * 100);
        const tvl = parseFloat(ethers.utils.formatEther(reserves.reserve0)) +
                   parseFloat(ethers.utils.formatUnits(reserves.reserve1, 18));

        console.log(`   ✅ FOUND POSITION!`);
        console.log(`   LP Tokens: ${ethers.utils.formatEther(lpBalance)}`);
        console.log(`   Pool Share: ${poolShare.toFixed(6)}%`);
        console.log(`   Pool TVL: $${tvl.toFixed(0)}`);
        console.log(`   Pair Address: ${pairAddress}`);
        console.log(`   Token0 Reserve: ${ethers.utils.formatUnits(reserves.reserve0, pair.name.includes('USDT') ? 18 : 18)}`);
        console.log(`   Token1 Reserve: ${ethers.utils.formatEther(reserves.reserve1)}\n`);

      } else {
        console.log(`   ℹ️  No position in this pair\n`);
      }

    } catch (error) {
      console.log(`   ❌ Error checking ${pair.name}:`, error.message);
    }
  }

  if (totalPositions > 0) {
    console.log(`🎉 Total V2 Positions: ${totalPositions}`);
    console.log('✅ Automated liquidity provision successful!');
  } else {
    console.log('❌ No V2 positions found');
  }
}

checkV2Positions();
