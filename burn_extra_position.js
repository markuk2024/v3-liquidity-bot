require('dotenv').config();

const { ethers } = require('ethers');

async function burnExtraPosition() {
  console.log('🔥 BURNING EXTRA POSITION - KEEPING ONLY ONE\n');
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
    console.log(`   Range: ${position1.tickLower} to ${position1.tickUpper}`);

    console.log(`\n🔍 Position ${tokenId2}:`);
    console.log(`   Liquidity: ${position2.liquidity.toString()}`);
    console.log(`   Range: ${position2.tickLower} to ${position2.tickUpper}`);

    // Keep the first one, burn the second one
    console.log(`\n🔥 Burning position ${tokenId2} (keeping ${tokenId1})...`);
    
    const tx = await positionManager.burn(tokenId2);
    console.log(`   ✅ Burn transaction: ${tx.hash}`);
    await tx.wait();

    // Check final count
    const finalBalance = await positionManager.balanceOf(wallet.address);
    console.log(`\n🎉 SUCCESS! Now have ${finalBalance.toString()} position(s)`);

  } catch (error) {
    console.error('❌ Failed to burn position:', error.message);
  }
}

burnExtraPosition();
