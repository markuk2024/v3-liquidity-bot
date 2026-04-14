require('dotenv').config();

// Emergency stop and position cleanup
async function emergencyStop() {
  console.log('🚨 EMERGENCY STOP - CLEANING UP POSITIONS\n');
  console.log('='.repeat(50));

  const { ethers } = require('ethers');
  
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

    console.log(`📊 Analyzing ${positionCount} positions...`);

    let activePosition = null;
    let emptyPositions = [];
    let feePositions = [];

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        console.log(`\n🔍 Position ${tokenId}:`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   Fees: USDT ${ethers.utils.formatUnits(position.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position.tokensOwed1)}`);

        if (position.liquidity.gt(0)) {
          activePosition = tokenId;
          console.log(`   ✅ ACTIVE POSITION - KEEPING`);
        } else if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
          feePositions.push(tokenId);
          console.log(`   💰 HAS FEES - COLLECT THEN BURN`);
        } else {
          emptyPositions.push(tokenId);
          console.log(`   🗑️ EMPTY - BURNING`);
        }
      } catch (error) {
        console.log(`   ❌ Error checking position: ${error.message}`);
      }
    }

    // Collect fees from fee positions
    for (const tokenId of feePositions) {
      try {
        const position = await positionManager.positions(tokenId);
        console.log(`\n💰 Collecting fees from position ${tokenId}...`);
        
        const collectParams = {
          tokenId: tokenId,
          recipient: wallet.address,
          amount0Max: position.tokensOwed0,
          amount1Max: position.tokensOwed1
        };

        const tx = await positionManager.collect(collectParams);
        console.log(`   ✅ Fees collected: ${tx.hash}`);
        await tx.wait();
        
        // Now burn it
        console.log(`   🔥 Burning position ${tokenId}...`);
        const burnTx = await positionManager.burn(tokenId);
        console.log(`   ✅ Burned: ${burnTx.hash}`);
        await burnTx.wait();
        
      } catch (error) {
        console.log(`   ❌ Failed to process position ${tokenId}: ${error.message}`);
      }
    }

    // Burn empty positions
    for (const tokenId of emptyPositions) {
      try {
        console.log(`\n🔥 Burning empty position ${tokenId}...`);
        const tx = await positionManager.burn(tokenId);
        console.log(`   ✅ Burned: ${tx.hash}`);
        await tx.wait();
      } catch (error) {
        console.log(`   ❌ Failed to burn position ${tokenId}: ${error.message}`);
      }
    }

    console.log(`\n🎉 CLEANUP COMPLETE:`);
    console.log(`   Active position kept: ${activePosition || 'None'}`);
    console.log(`   Fee positions collected & burned: ${feePositions.length}`);
    console.log(`   Empty positions burned: ${emptyPositions.length}`);

    // Check final status
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`   Final position count: ${finalBalance.toString()}`);

  } catch (error) {
    console.error('❌ Emergency stop failed:', error.message);
  }
}

emergencyStop();
