require('dotenv').config();
const { ethers } = require('ethers');

// Debug position liquidity values
async function debugPositions() {
  console.log('🔍 DEBUGGING POSITION LIQUIDITY VALUES\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    provider
  );

  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  try {
    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`Total positions: ${positionCount}\n`);

    for (let i = 0; i < positionCount; i++) {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
      const position = await positionManager.positions(tokenId);

      console.log(`Position ${tokenId}:`);
      console.log(`  Raw liquidity: ${position.liquidity}`);
      console.log(`  Formatted liquidity: ${ethers.utils.formatEther(position.liquidity)}`);
      console.log(`  Is zero check: ${position.liquidity.eq(0)}`);
      console.log(`  Is greater than zero: ${position.liquidity.gt(0)}\n`);
    }

  } catch (error) {
    console.error('Error:', error.message);
  }
}

debugPositions();
