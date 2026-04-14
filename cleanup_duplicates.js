require('dotenv').config();

// Clean up duplicate/similar positions
async function cleanupDuplicatePositions() {
  console.log('🧹 CLEANING DUPLICATE POSITIONS\n');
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

    console.log(`📊 Analyzing ${positionCount} positions for duplicates...`);

    // Group positions by fee tier and similar ranges
    const positionGroups = [];

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        // Only consider positions with liquidity
        if (position.liquidity.gt(0)) {
          positionGroups.push({
            tokenId: tokenId.toString(),
            fee: position.fee,
            tickLower: position.tickLower,
            tickUpper: position.tickUpper,
            liquidity: position.liquidity,
            token0: position.token0,
            token1: position.token1,
            tokensOwed0: position.tokensOwed0,
            tokensOwed1: position.tokensOwed1
          });
        }
      } catch (error) {
        console.log(`   ❌ Error reading position ${i}: ${error.message}`);
      }
    }

    console.log(`\n📊 Found ${positionGroups.length} active positions:`);

    // Display all active positions
    positionGroups.forEach((pos, index) => {
      console.log(`\n   Position #${index + 1} (ID: ${pos.tokenId}):`);
      console.log(`     Range: ${pos.tickLower} to ${pos.tickUpper}`);
      console.log(`     Liquidity: ${pos.liquidity.toString()}`);
      console.log(`     Fee tier: ${pos.fee}`);
    });

    // Find duplicates (positions with very similar ranges)
    const duplicates = [];
    const TICK_THRESHOLD = 100; // Consider positions within 100 ticks as duplicates

    for (let i = 0; i < positionGroups.length; i++) {
      for (let j = i + 1; j < positionGroups.length; j++) {
        const pos1 = positionGroups[i];
        const pos2 = positionGroups[j];
        
        // Check if same fee tier and similar ranges
        if (pos1.fee === pos2.fee && 
            pos1.token0 === pos2.token0 && 
            pos1.token1 === pos2.token1) {
          
          const lowerDiff = Math.abs(pos1.tickLower - pos2.tickLower);
          const upperDiff = Math.abs(pos1.tickUpper - pos2.tickUpper);
          
          if (lowerDiff <= TICK_THRESHOLD && upperDiff <= TICK_THRESHOLD) {
            duplicates.push([pos1, pos2]);
            console.log(`\n🔍 DUPLICATE FOUND:`);
            console.log(`   Position 1: ${pos1.tokenId} (${pos1.tickLower} to ${pos1.tickUpper})`);
            console.log(`   Position 2: ${pos2.tokenId} (${pos2.tickLower} to ${pos2.tickUpper})`);
            console.log(`   Difference: ${lowerDiff}/${upperDiff} ticks`);
          }
        }
      }
    }

    if (duplicates.length === 0) {
      console.log(`\n✅ No duplicate positions found!`);
      return;
    }

    console.log(`\n🎯 Found ${duplicates.length} duplicate pairs. Cleaning up...`);

    // For each duplicate pair, keep the one with more liquidity and remove the other
    for (const [pos1, pos2] of duplicates) {
      const keep = pos1.liquidity.gt(pos2.liquidity) ? pos1 : pos2;
      const remove = pos1.liquidity.gt(pos2.liquidity) ? pos2 : pos1;

      console.log(`\n🔄 Processing duplicate pair:`);
      console.log(`   Keep: ${keep.tokenId} (liquidity: ${keep.liquidity.toString()})`);
      console.log(`   Remove: ${remove.tokenId} (liquidity: ${remove.liquidity.toString()})`);

      try {
        // Collect any fees first
        if (remove.tokensOwed0.gt(0) || remove.tokensOwed1.gt(0)) {
          console.log(`   💰 Collecting fees from position to remove...`);
          const collectParams = {
            tokenId: remove.tokenId,
            recipient: wallet.address,
            amount0Max: remove.tokensOwed0,
            amount1Max: remove.tokensOwed1
          };

          const collectTx = await positionManager.collect(collectParams);
          console.log(`   ✅ Fees collected: ${collectTx.hash}`);
          await collectTx.wait();
        }

        // Remove liquidity
        if (remove.liquidity.gt(0)) {
          console.log(`   🔄 Removing liquidity...`);
          const decreaseParams = {
            tokenId: remove.tokenId,
            liquidity: remove.liquidity,
            amount0Min: 0,
            amount1Min: 0,
            deadline: Math.floor(Date.now() / 1000) + 300
          };

          const decreaseTx = await positionManager.decreaseLiquidity(decreaseParams);
          console.log(`   ✅ Liquidity removed: ${decreaseTx.hash}`);
          await decreaseTx.wait();

          // Collect the tokens
          const collectParams = {
            tokenId: remove.tokenId,
            recipient: wallet.address,
            amount0Max: ethers.constants.MaxUint128,
            amount1Max: ethers.constants.MaxUint128
          };

          const collectTx = await positionManager.collect(collectParams);
          console.log(`   ✅ Tokens collected: ${collectTx.hash}`);
          await collectTx.wait();
        }

        // Burn the empty position
        console.log(`   🔥 Burning empty position...`);
        const burnTx = await positionManager.burn(remove.tokenId);
        console.log(`   ✅ Position burned: ${burnTx.hash}`);
        await burnTx.wait();

        console.log(`   🎉 Successfully removed duplicate position ${remove.tokenId}`);

      } catch (error) {
        console.error(`   ❌ Failed to remove position ${remove.tokenId}: ${error.message}`);
      }
    }

    console.log(`\n🎉 CLEANUP COMPLETE!`);
    console.log(`   Removed ${duplicates.length} duplicate positions`);
    console.log(`   Kept the position with highest liquidity in each pair`);

  } catch (error) {
    console.error('❌ Cleanup failed:', error.message);
  }
}

cleanupDuplicatePositions();
