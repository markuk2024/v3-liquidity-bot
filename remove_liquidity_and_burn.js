require('dotenv').config();

const { ethers } = require('ethers');

async function removeLiquidityAndBurn() {
  console.log('💰 REMOVING LIQUIDITY + COLLECTING FEES + BURNING\n');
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
        "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) external payable returns (uint256 amount0, uint256 amount1)",
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
        "function burn(uint256 tokenId) external payable"
      ],
      wallet
    );

    const balance = await positionManager.balanceOf(wallet.address);
    console.log(`📊 Found ${balance.toString()} positions`);

    // Get both positions
    const tokenId1 = await positionManager.tokenOfOwnerByIndex(wallet.address, 0);
    const tokenId2 = await positionManager.tokenOfOwnerByIndex(wallet.address, 1);

    const position1 = await positionManager.positions(tokenId1);
    const position2 = await positionManager.positions(tokenId2);

    console.log(`\n🔍 Position ${tokenId1}:`);
    console.log(`   Liquidity: ${position1.liquidity.toString()}`);
    console.log(`   Fees: USDT ${ethers.utils.formatUnits(position1.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position1.tokensOwed1)}`);

    console.log(`\n🔍 Position ${tokenId2} (TO REMOVE):`);
    console.log(`   Liquidity: ${position2.liquidity.toString()}`);
    console.log(`   Fees: USDT ${ethers.utils.formatUnits(position2.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position2.tokensOwed1)}`);

    // Step 1: Collect any fees from position 2
    if (position2.tokensOwed0.gt(0) || position2.tokensOwed1.gt(0)) {
      console.log(`\n💰 Collecting fees from position ${tokenId2}...`);
      const collectParams = {
        tokenId: tokenId2,
        recipient: wallet.address,
        amount0Max: position2.tokensOwed0,
        amount1Max: position2.tokensOwed1
      };

      const collectTx = await positionManager.collect(collectParams);
      console.log(`   ✅ Collect transaction: ${collectTx.hash}`);
      await collectTx.wait();
    }

    // Step 2: Remove all liquidity from position 2
    console.log(`\n🔄 Removing all liquidity from position ${tokenId2}...`);
    const deadline = Math.floor(Date.now() / 1000) + 3600; // 1 hour deadline
    
    const decreaseParams = {
      tokenId: tokenId2,
      liquidity: position2.liquidity,
      amount0Min: 0,
      amount1Min: 0,
      deadline: deadline
    };

    const decreaseTx = await positionManager.decreaseLiquidity(decreaseParams);
    console.log(`   ✅ Remove liquidity transaction: ${decreaseTx.hash}`);
    await decreaseTx.wait();

    // Step 3: Burn the now-empty position
    console.log(`\n🔥 Burning position ${tokenId2}...`);
    const burnTx = await positionManager.burn(tokenId2);
    console.log(`   ✅ Burn transaction: ${burnTx.hash}`);
    await burnTx.wait();

    // Check final count
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`\n🎉 SUCCESS! Now have ${finalBalance.toString()} position(s)`);
    console.log(`   Kept position: ${tokenId1}`);
    console.log(`   Removed position: ${tokenId2}`);

  } catch (error) {
    console.error('❌ Failed:', error.message);
  }
}

removeLiquidityAndBurn();
