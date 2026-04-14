require('dotenv').config();

const { ethers } = require('ethers');

async function collectFeesAndBurn() {
  console.log('💰 COLLECTING FEES + BURNING EMPTY POSITION\n');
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

    // Find the empty position with fees
    const balance = await positionManager.balanceOf(wallet.address);
    let emptyPositionWithFees = null;

    for (let i = 0; i < balance.toNumber(); i++) {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
      const position = await positionManager.positions(tokenId);
      
      if (position.liquidity.eq(0) && (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0))) {
        emptyPositionWithFees = tokenId;
        break;
      }
    }

    if (!emptyPositionWithFees) {
      console.log('❌ No empty position with fees found');
      return;
    }

    const position = await positionManager.positions(emptyPositionWithFees);
    
    console.log(`🔍 Position ${emptyPositionWithFees}:`);
    console.log(`   Liquidity: ${position.liquidity.toString()}`);
    console.log(`   Fees: USDT ${ethers.utils.formatUnits(position.tokensOwed0, 18)}, WBNB ${ethers.utils.formatEther(position.tokensOwed1)}`);

    // Collect the fees
    console.log(`\n💰 Collecting fees...`);
    const collectParams = {
      tokenId: emptyPositionWithFees,
      recipient: wallet.address,
      amount0Max: position.tokensOwed0,
      amount1Max: position.tokensOwed1
    };

    const collectTx = await positionManager.collect(collectParams);
    console.log(`   ✅ Collect transaction: ${collectTx.hash}`);
    await collectTx.wait();

    // Now burn the empty position
    console.log(`\n🔥 Burning empty position...`);
    const burnTx = await positionManager.burn(emptyPositionWithFees);
    console.log(`   ✅ Burn transaction: ${burnTx.hash}`);
    await burnTx.wait();

    // Check final count
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`\n🎉 SUCCESS! Now have ${finalBalance.toString()} position(s)`);

  } catch (error) {
    console.error('❌ Failed:', error.message);
  }
}

collectFeesAndBurn();
