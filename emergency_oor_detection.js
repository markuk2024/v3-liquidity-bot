require('dotenv').config();

// Emergency OOR detection and fee collection script
async function emergencyOORDetection() {
  console.log('🚨 EMERGENCY OOR DETECTION & FEE COLLECTION\n');
  console.log('=' .repeat(50));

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
        "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) external payable returns (uint256 amount0, uint256 amount1)"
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

    console.log(`📊 Checking ${positionCount} positions for OOR status...`);

    let oorPositions = 0;
    let totalFeesCollected = { usdt: 0, wbnb: 0 };

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        const isInRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
        
        console.log(`\n🔍 Position ${tokenId}:`);
        console.log(`   Range: ${position.tickLower} to ${position.tickUpper}`);
        console.log(`   Current tick: ${currentTick}`);
        console.log(`   In range: ${isInRange ? '✅ YES' : '❌ NO'}`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   USDT fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
        console.log(`   WBNB fees: ${ethers.utils.formatEther(position.tokensOwed1)}`);

        if (!isInRange && (position.liquidity.gt(0) || position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0))) {
          console.log(`   🚨 POSITION OOR WITH VALUE - EMERGENCY COLLECTION...`);
          oorPositions++;

          // Collect fees first
          if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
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

          // Remove liquidity
          if (position.liquidity.gt(0)) {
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

              // Collect the remaining tokens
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
        }

      } catch (error) {
        console.log(`   ❌ Error checking position: ${error.message}`);
      }
    }

    console.log(`\n🎉 EMERGENCY COLLECTION SUMMARY:`);
    console.log(`   OOR positions processed: ${oorPositions}`);
    console.log(`   USDT collected: ${totalFeesCollected.usdt}`);
    console.log(`   WBNB collected: ${totalFeesCollected.wbnb}`);

    if (oorPositions === 0) {
      console.log(`   ✅ No OOR positions found - all safe!`);
    }

  } catch (error) {
    console.error('❌ Emergency detection failed:', error.message);
  }
}

emergencyOORDetection();
