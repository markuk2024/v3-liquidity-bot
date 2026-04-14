require('dotenv').config();
const { ethers } = require('ethers');

// Final attempt to collect fees using direct approach
async function finalFeeCollection() {
  console.log('💰 FINAL FEE COLLECTION ATTEMPT\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Position Manager ABI matching manual_remove.js exactly
  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    wallet
  );

  const positions = ["5031327", "6187271", "6451159"];
  
  // Check balance before
  const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955",
    ["function balanceOf(address) view returns (uint256)"], provider);
  const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    ["function balanceOf(address) view returns (uint256)"], provider);

  const [usdtBefore, wbnbBefore] = await Promise.all([
    usdtContract.balanceOf(wallet.address),
    wbnbContract.balanceOf(wallet.address)
  ]);

  console.log('Before collection:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtBefore, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbBefore)}\n`);

  for (const tokenIdStr of positions) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      const position = await positionManager.positions(tokenId);
      
      console.log(`🎯 Position ${tokenId}:`);
      console.log(`   Fees available: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);

      if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
        // Try collect with struct syntax
        const collectParams = {
          tokenId: tokenId,
          recipient: wallet.address,
          amount0Max: ethers.constants.MaxUint128,
          amount1Max: ethers.constants.MaxUint128
        };

        console.log('   Attempting collection...');
        const tx = await positionManager.collect(collectParams);
        const receipt = await tx.wait();
        console.log(`   ✅ Success! Tx: ${receipt.transactionHash}`);
      } else {
        console.log('   No fees to collect');
      }

    } catch (error) {
      console.log(`   ❌ Error: ${error.message}`);
    }
    console.log();
  }

  // Check balance after
  const [usdtAfter, wbnbAfter] = await Promise.all([
    usdtContract.balanceOf(wallet.address),
    wbnbContract.balanceOf(wallet.address)
  ]);

  console.log('After collection:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtAfter, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbAfter)}`);
  
  const usdtDiff = usdtAfter.sub(usdtBefore);
  const wbnbDiff = wbnbAfter.sub(wbnbBefore);
  
  console.log('\nCollected:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtDiff, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbDiff)}`);
}

finalFeeCollection();
