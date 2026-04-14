require('dotenv').config();

const { ethers } = require('ethers');

async function collectAllFeesAndCleanup() {
  console.log('💰 COLLECTING ALL FEES + CLEANUP\n');
  console.log('='.repeat(50));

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
        "function burn(uint256 tokenId) external payable"
      ],
      wallet
    );

    const balance = await positionManager.balanceOf(wallet.address);
    console.log(`📊 Found ${balance.toString()} positions`);

    let totalFeesCollected = { usdt: ethers.BigNumber.from(0), wbnb: ethers.BigNumber.from(0) };
    let positionsBurned = 0;

    for (let i = 0; i < balance.toNumber(); i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);
        
        console.log(`\n🔍 Position ${tokenId}:`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   Fees: USDT ${ethers.utils.formatUnits(position.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position.tokensOwed1)}`);

        // Collect fees if any
        if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
          console.log(`   💰 Collecting fees...`);
          const collectParams = {
            tokenId: tokenId,
            recipient: wallet.address,
            amount0Max: position.tokensOwed0,
            amount1Max: position.tokensOwed1
          };

          const collectTx = await positionManager.collect(collectParams);
          console.log(`   ✅ Collect transaction: ${collectTx.hash}`);
          await collectTx.wait();

          totalFeesCollected.usdt = totalFeesCollected.usdt.add(position.tokensOwed0);
          totalFeesCollected.wbnb = totalFeesCollected.wbnb.add(position.tokensOwed1);
        }

        // Burn if empty liquidity
        if (position.liquidity.eq(0)) {
          console.log(`   🔥 Burning empty position...`);
          const burnTx = await positionManager.burn(tokenId);
          console.log(`   ✅ Burn transaction: ${burnTx.hash}`);
          await burnTx.wait();
          positionsBurned++;
        } else {
          console.log(`   📍 Keeping active position`);
        }

      } catch (error) {
        console.log(`   ❌ Error processing position: ${error.message}`);
      }
    }

    console.log(`\n🎉 SUMMARY:`);
    console.log(`   💰 Total USDT collected: ${ethers.utils.formatUnits(totalFeesCollected.usdt, 18)}`);
    console.log(`   💰 Total WBNB collected: ${ethers.utils.formatEther(totalFeesCollected.wbnb)}`);
    console.log(`   🔥 Positions burned: ${positionsBurned}`);

    // Check final state
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`   📊 Final position count: ${finalBalance.toString()}`);

  } catch (error) {
    console.error('❌ Failed:', error.message);
  }
}

collectAllFeesAndCleanup();
