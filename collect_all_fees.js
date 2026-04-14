require('dotenv').config();
const { ethers } = require('ethers');

// Collect fees from ALL positions with uncollected fees
async function collectAllFees() {
  console.log('💰 COLLECTING FEES FROM ALL POSITIONS\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)"
    ],
    wallet
  );

  // Check balance before
  const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955",
    ["function balanceOf(address) view returns (uint256)"], provider);
  const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    ["function balanceOf(address) view returns (uint256)"], provider);

  const [usdtBefore, wbnbBefore] = await Promise.all([
    usdtContract.balanceOf(wallet.address),
    wbnbContract.balanceOf(wallet.address)
  ]);

  console.log('Balance before collection:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtBefore, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbBefore)}\n`);

  try {
    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(`Found ${positionCount} positions to check...\n`);

    let totalCollected = { usdt: 0, wbnb: 0 };

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);
        const hasLiquidity = position.liquidity.gt(0);

        console.log(`🎯 Position ${tokenId}:`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   USDT Fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
        console.log(`   WBNB Fees: ${ethers.utils.formatEther(position.tokensOwed1)}`);

        if (hasFees) {
          // Collect fees
          const collectParams = {
            tokenId: tokenId,
            recipient: wallet.address,
            amount0Max: ethers.constants.MaxUint128,
            amount1Max: ethers.constants.MaxUint128
          };

          try {
            console.log('   💰 Collecting fees...');
            const collectTx = await positionManager.collect(collectParams);
            await collectTx.wait();
            console.log('   ✅ Fees collected successfully!');

            // Add to totals
            totalCollected.usdt += parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
            totalCollected.wbnb += parseFloat(ethers.utils.formatEther(position.tokensOwed1));

          } catch (collectError) {
            console.log(`   ❌ Collection failed: ${collectError.message}`);
          }
        } else {
          console.log('   ℹ️ No fees to collect');
        }

        if (hasLiquidity) {
          console.log('   ⚠️ Has liquidity - consider removing if imbalanced');
        }

        console.log();

      } catch (error) {
        console.log(`❌ Error checking position ${i}:`, error.message);
      }
    }

    // Check balance after
    const [usdtAfter, wbnbAfter] = await Promise.all([
      usdtContract.balanceOf(wallet.address),
      wbnbContract.balanceOf(wallet.address)
    ]);

    console.log('Balance after collection:');
    console.log(`USDT: ${ethers.utils.formatUnits(usdtAfter, 18)}`);
    console.log(`WBNB: ${ethers.utils.formatEther(wbnbAfter)}`);
    
    const usdtDiff = usdtAfter.sub(usdtBefore);
    const wbnbDiff = wbnbAfter.sub(wbnbBefore);
    
    console.log('\n💰 TOTAL COLLECTED:');
    console.log(`USDT: ${ethers.utils.formatUnits(usdtDiff, 18)}`);
    console.log(`WBNB: ${ethers.utils.formatEther(wbnbDiff)}`);
    
    const totalValue = parseFloat(ethers.utils.formatUnits(usdtDiff, 18)) + (parseFloat(ethers.utils.formatEther(wbnbDiff)) * 600);
    console.log(`Estimated value: $${totalValue.toFixed(2)}`);

  } catch (error) {
    console.error('❌ Error in fee collection:', error.message);
  }
}

collectAllFees();
