require('dotenv').config();
const { ethers } = require('ethers');

// Collect fees using the exact working approach from manual_remove.js
async function collectFeesWorking() {
  console.log('💰 COLLECTING FEES - WORKING METHOD\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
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

  console.log('Balance before:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtBefore, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbBefore)}\n`);

  // Positions with fees
  const positions = ["5031327", "6187271", "6451159"];

  for (const tokenIdStr of positions) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      console.log(`🎯 Position ${tokenId}:`);

      // Get position info
      const position = await positionManager.positions(tokenId);
      const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);

      if (hasFees) {
        console.log(`   Available fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);

        // Collect fees - exact same approach as manual_remove.js
        const collectParams = {
          tokenId: tokenId,
          recipient: wallet.address,
          amount0Max: ethers.constants.MaxUint128,
          amount1Max: ethers.constants.MaxUint128
        };

        try {
          const collectTx = await positionManager.collect(collectParams);
          await collectTx.wait();
          console.log(`   ✅ Fees collected successfully!`);
        } catch (collectError) {
          console.log(`   ⚠️ Collection failed: ${collectError.message}`);
          
          // Try alternative approach - decrease liquidity first (even if 0)
          if (position.liquidity.gt(0)) {
            try {
              const deadline = Math.floor(Date.now() / 1000) + 300;
              const decreaseParams = {
                tokenId: tokenId,
                liquidity: position.liquidity,
                amount0Min: 0,
                amount1Min: 0,
                deadline: deadline
              };
              
              const decreaseTx = await positionManager.decreaseLiquidity(decreaseParams);
              await decreaseTx.wait();
              console.log(`   🔄 Liquidity decreased, trying collection again...`);
              
              // Try collecting again
              const collectTx2 = await positionManager.collect(collectParams);
              await collectTx2.wait();
              console.log(`   ✅ Fees collected after liquidity decrease!`);
            } catch (decreaseError) {
              console.log(`   ❌ Decrease failed: ${decreaseError.message}`);
            }
          }
        }
      } else {
        console.log(`   No fees to collect`);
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

  console.log('Balance after:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtAfter, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbAfter)}`);
  
  const usdtDiff = usdtAfter.sub(usdtBefore);
  const wbnbDiff = wbnbAfter.sub(wbnbBefore);
  
  console.log('\n💰 COLLECTED:');
  console.log(`USDT: ${ethers.utils.formatUnits(usdtDiff, 18)}`);
  console.log(`WBNB: ${ethers.utils.formatEther(wbnbDiff)}`);
  
  const totalValue = parseFloat(ethers.utils.formatUnits(usdtDiff, 18)) + (parseFloat(ethers.utils.formatEther(wbnbDiff)) * 600);
  console.log(`Estimated value: $${totalValue.toFixed(2)}`);
}

collectFeesWorking();
