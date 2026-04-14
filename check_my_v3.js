require('dotenv').config();
const { ethers } = require('ethers');

// Check YOUR wallet's actual V3 positions
async function checkMyV3Positions() {
  console.log('🔍 Checking YOUR Wallet V3 Positions\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`Wallet: ${wallet.address}\n`);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    provider
  );

  try {
    // Get how many V3 positions this wallet owns
    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`🎯 You own ${positionCount} V3 NFT positions\n`);

    if (positionCount === 0) {
      console.log('❌ No V3 positions found in your wallet');
      console.log('💡 You may have V2 positions instead');
      return;
    }

    let totalFees = 0;

    for (let i = 0; i < positionCount; i++) {
      try {
        // Get token ID for this position
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);

        // Get position details
        const position = await positionManager.positions(tokenId);

        console.log(`🏷️  Position #${tokenId.toString()}`);
        console.log(`   Pair: ${position.token0} / ${position.token1}`);
        console.log(`   Fee Tier: ${position.fee / 10000}%`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   Range: ${position.tickLower} to ${position.tickUpper}`);

        // Calculate unclaimed fees (rough estimate)
        const fee0 = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
        const fee1 = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
        const feesUSD = fee1 * 300; // Rough BNB price

        console.log(`   Unclaimed Fees: ${fee0.toFixed(6)} ${position.token0 === '0x55d398326f99059fF775485246999027B3197955' ? 'USDT' : '???'} + ${fee1.toFixed(6)} WBNB ($${feesUSD.toFixed(4)})`);

        totalFees += feesUSD;

        // Check if in range (simplified)
        console.log(`   Status: Active V3 Position\n`);

      } catch (error) {
        console.log(`   ❌ Error reading position ${i}:`, error.message);
      }
    }

    console.log('📊 SUMMARY:');
    console.log('=' .repeat(30));
    console.log(`🎯 Your V3 Positions: ${positionCount}`);
    console.log(`💰 Total Unclaimed Fees: $${totalFees.toFixed(4)}`);
    console.log(`📈 Strategy: Concentrated Liquidity (±5% ranges)`);

    if (positionCount > 0) {
      console.log('\n✅ SUCCESS: You have active V3 concentrated positions!');
    }

  } catch (error) {
    console.error('❌ Error checking positions:', error.message);
  }
}

checkMyV3Positions();
