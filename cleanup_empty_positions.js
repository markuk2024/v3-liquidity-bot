require('dotenv').config();

// Clean up empty positions and ensure OOR positions are properly handled
async function cleanupEmptyPositions() {
  console.log('🧹 CLEANING UP EMPTY POSITIONS & OOR HANDLING\n');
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

    // Get current tick
    const poolContract = new ethers.Contract(
      "0x172fcD41E0913e95784454622d1c3724f546f849",
      ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
      provider
    );

    const slot0 = await poolContract.slot0();
    const currentTick = slot0.tick;

    console.log(`📊 Current tick: ${currentTick}`);

    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`📊 Checking ${positionCount} positions for cleanup...`);

    let emptyPositions = 0;
    let oorWithFees = 0;
    let totalFeesCollected = { usdt: 0, wbnb: 0 };
    let burnedPositions = 0;

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        const isInRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
        const hasLiquidity = position.liquidity.gt(0);
        const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);
        
        console.log(`\n🔍 Position ${tokenId}:`);
        console.log(`   Range: ${position.tickLower} to ${position.tickUpper}`);
        console.log(`   Current tick: ${currentTick}`);
        console.log(`   In range: ${isInRange ? '✅ YES' : '❌ NO'}`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   USDT fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
        console.log(`   WBNB fees: ${ethers.utils.formatEther(position.tokensOwed1)}`);

        // Case 1: Empty position (no liquidity, no fees) - burn it
        if (!hasLiquidity && !hasFees) {
          console.log(`   🗑️  EMPTY POSITION - BURNING...`);
          emptyPositions++;
          
          try {
            const tx = await positionManager.burn(tokenId);
            console.log(`   ✅ Position burned: ${tx.hash}`);
            await tx.wait();
            burnedPositions++;
          } catch (burnError) {
            console.log(`   ❌ Burn failed: ${burnError.message}`);
          }
        }
        // Case 2: OOR with fees - collect fees
        else if (!isInRange && hasFees) {
          console.log(`   💰 OOR WITH FEES - COLLECTING...`);
          oorWithFees++;

          try {
            const collectParams = {
              tokenId: tokenId,
              recipient: wallet.address,
              amount0Max: position.tokensOwed0,
              amount1Max: position.tokensOwed1
            };

            const tx = await positionManager.collect(collectParams);
            console.log(`   ✅ Fees collected: ${tx.hash}`);
            await tx.wait();

            totalFeesCollected.usdt += parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
            totalFeesCollected.wbnb += parseFloat(ethers.utils.formatEther(position.tokensOwed1));

          } catch (collectError) {
            console.log(`   ❌ Fee collection failed: ${collectError.message}`);
          }
        }
        // Case 3: OOR with liquidity but no fees - remove liquidity
        else if (!isInRange && hasLiquidity && !hasFees) {
          console.log(`   🔄 OOR WITH LIQUIDITY - REMOVING...`);
          
          try {
            const decreaseParams = {
              tokenId: tokenId,
              liquidity: position.liquidity,
              amount0Min: 0,
              amount1Min: 0,
              deadline: Math.floor(Date.now() / 1000) + 300
            };

            const tx = await positionManager.decreaseLiquidity(decreaseParams);
            console.log(`   ✅ Liquidity removed: ${tx.hash}`);
            await tx.wait();

            // Collect the tokens after liquidity removal
            const collectParams = {
              tokenId: tokenId,
              recipient: wallet.address,
              amount0Max: ethers.constants.MaxUint256,
              amount1Max: ethers.constants.MaxUint256
            };

            const collectTx = await positionManager.collect(collectParams);
            console.log(`   ✅ Tokens collected: ${collectTx.hash}`);
            await collectTx.wait();

          } catch (decreaseError) {
            console.log(`   ❌ Liquidity removal failed: ${decreaseError.message}`);
          }
        }
        // Case 4: In range with liquidity - leave alone
        else if (isInRange && hasLiquidity) {
          console.log(`   ✅ IN RANGE WITH LIQUIDITY - LEAVING ALONE`);
        }
        // Case 5: In range with fees only - collect fees
        else if (isInRange && !hasLiquidity && hasFees) {
          console.log(`   💰 IN RANGE WITH FEES ONLY - COLLECTING...`);
          
          try {
            const collectParams = {
              tokenId: tokenId,
              recipient: wallet.address,
              amount0Max: position.tokensOwed0,
              amount1Max: position.tokensOwed1
            };

            const tx = await positionManager.collect(collectParams);
            console.log(`   ✅ Fees collected: ${tx.hash}`);
            await tx.wait();

            totalFeesCollected.usdt += parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
            totalFeesCollected.wbnb += parseFloat(ethers.utils.formatEther(position.tokensOwed1));

          } catch (collectError) {
            console.log(`   ❌ Fee collection failed: ${collectError.message}`);
          }
        }

      } catch (error) {
        console.log(`   ❌ Error checking position: ${error.message}`);
      }
    }

    console.log(`\n🎉 CLEANUP SUMMARY:`);
    console.log(`   Empty positions found: ${emptyPositions}`);
    console.log(`   Positions burned: ${burnedPositions}`);
    console.log(`   OOR positions with fees processed: ${oorWithFees}`);
    console.log(`   USDT collected: ${totalFeesCollected.usdt}`);
    console.log(`   WBNB collected: ${totalFeesCollected.wbnb}`);

    // Check final wallet balances
    const usdtContract = new ethers.Contract(
      "0x55d398326f99059fF775485246999027B3197955",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );
    const wbnbContract = new ethers.Contract(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      ["function balanceOf(address) view returns (uint256)"],
      provider
    );

    const usdtBalance = await usdtContract.balanceOf(wallet.address);
    const wbnbBalance = await wbnbContract.balanceOf(wallet.address);

    console.log(`\n💰 FINAL WALLET BALANCES:`);
    console.log(`   USDT: ${ethers.utils.formatUnits(usdtBalance, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(wbnbBalance)}`);

    // Check if minimum balances are met
    const MIN_USDT = 22;
    const MIN_WBNB = 0.021;
    const usdtOk = parseFloat(ethers.utils.formatUnits(usdtBalance, 18)) >= MIN_USDT;
    const wbnbOk = parseFloat(ethers.utils.formatEther(wbnbBalance)) >= MIN_WBNB;

    if (usdtOk && wbnbOk) {
      console.log(`\n✅ Minimum balances satisfied (USDT≥${MIN_USDT}, WBNB≥${MIN_WBNB})`);
    } else {
      console.log(`\n⚠️  Below minimum balances!`);
      console.log(`   USDT target: ${MIN_USDT}, have: ${ethers.utils.formatUnits(usdtBalance, 18)}`);
      console.log(`   WBNB target: ${MIN_WBNB}, have: ${ethers.utils.formatEther(wbnbBalance)}`);
      console.log(`   💡 Run: node auto_swap_balances.js`);
    }

  } catch (error) {
    console.error('❌ Cleanup failed:', error.message);
  }
}

cleanupEmptyPositions();
