require('dotenv').config();
const { ethers } = require('ethers');

// Uniswap V3 Position Manager on BSC
const POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";

// ERC721 ABI for balanceOf and tokenOfOwnerByIndex
const ERC721_ABI = [
  "function balanceOf(address owner) external view returns (uint256)",
  "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
  "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
];

async function checkPositions() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const positionManager = new ethers.Contract(POSITION_MANAGER, ERC721_ABI, wallet);

  console.log('🔍 Checking Uniswap V3 Positions...\n');
  console.log('Wallet:', wallet.address);

  try {
    // Check how many positions the wallet owns
    const balance = await positionManager.balanceOf(wallet.address);
    console.log(`Total positions owned: ${balance.toString()}\n`);

    if (balance.toNumber() === 0) {
      console.log('❌ No positions found. Mint may have failed.');
      return;
    }

    // List all positions
    for (let i = 0; i < balance.toNumber(); i++) {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
      console.log(`Position #${i + 1}:`);
      console.log(`- Token ID: ${tokenId.toString()}`);

      // Get position details
      const position = await positionManager.positions(tokenId);
      console.log(`- Token0: ${position.token0}`);
      console.log(`- Token1: ${position.token1}`);
      console.log(`- Fee: ${position.fee} (${position.fee / 10000}%)`);
      console.log(`- Tick Range: ${position.tickLower} to ${position.tickUpper}`);
      console.log(`- Liquidity: ${position.liquidity.toString()}`);
      console.log(`- Fee Growth 0: ${position.feeGrowthInside0LastX128.toString()}`);
      console.log(`- Fee Growth 1: ${position.feeGrowthInside1LastX128.toString()}`);
      console.log(`- Tokens Owed 0: ${position.tokensOwed0.toString()}`);
      console.log(`- Tokens Owed 1: ${position.tokensOwed1.toString()}\n`);
    }

    if (balance.toNumber() > 0) {
      console.log('✅ Position(s) found! Mint was successful.');
    }

  } catch (error) {
    console.error('❌ Error checking positions:', error.message);
  }
}

checkPositions();
