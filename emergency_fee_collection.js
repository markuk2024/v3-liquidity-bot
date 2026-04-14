require('dotenv').config();
const { ethers } = require('ethers');

// Emergency fee collection from all positions
async function emergencyFeeCollection() {
  console.log('🚨 EMERGENCY FEE COLLECTION\n');
  console.log('=' .repeat(40));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
        "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) external payable returns (uint256 amount0, uint256 amount1)",
        "function burn(uint256 tokenId) external payable"
      ],
      wallet
    );

    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`📊 Found ${positionCount} positions`);

    // Token contracts
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) external view returns (uint256)"], provider);
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) external view returns (uint256)"], provider);
    
    const [balanceBeforeUSDT, balanceBeforeWBNB] = await Promise.all([
      usdtContract.balanceOf(wallet.address),
      wbnbContract.balanceOf(wallet.address)
    ]);

    console.log(`💰 Balance Before: ${ethers.utils.formatUnits(balanceBeforeUSDT, 18)} USDT, ${ethers.utils.formatEther(balanceBeforeWBNB)} WBNB`);

    let totalCollectedUSDT = ethers.BigNumber.from(0);
    let totalCollectedWBNB = ethers.BigNumber.from(0);

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        console.log(`\n🔍 Position ${tokenId}:`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   USDT Owed: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
        console.log(`   WBNB Owed: ${ethers.utils.formatEther(position.tokensOwed1)}`);

        // Collect fees first
        if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
          console.log(`   💰 Collecting fees...`);
          
          const collectParams = {
            tokenId: tokenId,
            recipient: wallet.address,
            amount0Max: position.tokensOwed0,
            amount1Max: position.tokensOwed1
          };

          const tx = await positionManager.collect(collectParams);
          console.log(`   ✅ Fees collected: ${tx.hash}`);
          await tx.wait();

          totalCollectedUSDT = totalCollectedUSDT.add(position.tokensOwed0);
          totalCollectedWBNB = totalCollectedWBNB.add(position.tokensOwed1);
        }

        // Remove remaining liquidity
        if (position.liquidity.gt(0)) {
          console.log(`   🔄 Removing liquidity...`);
          
          const decreaseParams = {
            tokenId: tokenId,
            liquidity: position.liquidity,
            amount0Min: 0,
            amount1Min: 0,
            deadline: Math.floor(Date.now() / 1000) + 300
          };

          const tx = await positionManager.decreaseLiquidity(decreaseParams);
          console.log(`   ✅ Liquidity removed: ${tx.hash}`);
          const receipt = await tx.wait();

          // Collect the remaining tokens from liquidity removal
          const collectParams = {
            tokenId: tokenId,
            recipient: wallet.address,
            amount0Max: ethers.constants.MaxUint256,
            amount1Max: ethers.constants.MaxUint256
          };

          const collectTx = await positionManager.collect(collectParams);
          console.log(`   ✅ Tokens collected: ${collectTx.hash}`);
          await collectTx.wait();
        }

      } catch (error) {
        console.log(`   ❌ Error processing position: ${error.message}`);
      }
    }

    // Check final balances
    const [balanceAfterUSDT, balanceAfterWBNB] = await Promise.all([
      usdtContract.balanceOf(wallet.address),
      wbnbContract.balanceOf(wallet.address)
    ]);

    console.log(`\n💰 Balance After: ${ethers.utils.formatUnits(balanceAfterUSDT, 18)} USDT, ${ethers.utils.formatEther(balanceAfterWBNB)} WBNB`);

    const collectedUSDT = balanceAfterUSDT.sub(balanceBeforeUSDT);
    const collectedWBNB = balanceAfterWBNB.sub(balanceBeforeWBNB);

    console.log(`\n🎉 TOTAL COLLECTED:`);
    console.log(`   USDT: ${ethers.utils.formatUnits(collectedUSDT, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(collectedWBNB)}`);

  } catch (error) {
    console.error('❌ Emergency collection failed:', error.message);
  }
}

emergencyFeeCollection();
