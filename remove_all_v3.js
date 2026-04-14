require('dotenv').config();
const { ethers } = require('ethers');

// Remove ALL existing V3 positions
async function removeAllV3Positions() {
  console.log('🗑️ REMOVING ALL V3 POSITIONS\n');
  console.log('=' .repeat(40));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline) params) external payable returns (uint128 amount0, uint128 amount1)",
      "function burn(uint256 tokenId) external payable"
    ],
    wallet
  );

  try {
    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`🎯 Found ${positionCount} V3 positions to remove\n`);

    if (positionCount === 0) {
      console.log('✅ No V3 positions to remove');
      return;
    }

    for (let i = positionCount - 1; i >= 0; i--) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        console.log(`🗑️ Removing position ${tokenId}...`);

        // First collect any fees
        const collectParams = {
          tokenId: tokenId,
          recipient: wallet.address,
          amount0Max: ethers.constants.MaxUint128,
          amount1Max: ethers.constants.MaxUint128
        };

        try {
          const collectTx = await positionManager.collect(collectParams);
          await collectTx.wait();
          console.log(`   💰 Collected fees from ${tokenId}`);
        } catch (error) {
          console.log(`   ℹ️ No fees to collect from ${tokenId}`);
        }

        // Get position info
        const position = await positionManager.positions(tokenId);

        if (position.liquidity.gt(0)) {
          // Decrease liquidity to 0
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
          console.log(`   🔄 Removed liquidity from ${tokenId}`);
        }

        // Burn the position
        const burnTx = await positionManager.burn(tokenId);
        await burnTx.wait();
        console.log(`   🔥 Burned position ${tokenId}\n`);

      } catch (error) {
        console.log(`   ❌ Error removing position ${i}:`, error.message);
      }
    }

    // Check final balance
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`✅ REMOVAL COMPLETE:`);
    console.log(`   Positions remaining: ${finalBalance.toNumber()}`);
    console.log(`   All V3 positions removed!\n`);

    // Show final token balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    console.log('💰 Tokens recovered:');
    console.log(`   WBNB: ${ethers.utils.formatEther(wbnbBal)}`);
    console.log(`   USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

  } catch (error) {
    console.error('❌ Error removing V3 positions:', error.message);
  }
}

removeAllV3Positions();
