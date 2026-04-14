require('dotenv').config();
const { ethers } = require('ethers');

async function estimatePositionAges() {
  console.log('🔍 ESTIMATING POSITION CREATION TIMES\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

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
    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(`Found ${positionCount} positions\n`);

    // Get current time
    const currentTime = Date.now();
    console.log(`Current time: ${new Date(currentTime).toLocaleString()}\n`);

    // Collect all token IDs first
    const tokenIds = [];
    for (let i = 0; i < positionCount; i++) {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
      tokenIds.push(tokenId);
    }

    // Sort by token ID (lower = older)
    tokenIds.sort((a, b) => a.toNumber() - b.toNumber());

    console.log('📊 POSITION TIMELINE (sorted by age):\n');

    // Estimate ages based on token ID patterns
    const earliestToken = Math.min(...tokenIds.map(id => id.toNumber()));
    const latestToken = Math.max(...tokenIds.map(id => id.toNumber()));
    const tokenRange = latestToken - earliestToken;

    // Rough estimation: assume positions were created over the last few months
    // This is a simplified approach since we can't get exact timestamps
    const estimatedDaysSpan = 30; // Assume 30 days between earliest and latest
    const msPerToken = (estimatedDaysSpan * 24 * 60 * 60 * 1000) / tokenRange;

    for (let i = 0; i < tokenIds.length; i++) {
      try {
        const tokenId = tokenIds[i];
        const position = await positionManager.positions(tokenId);
        
        // Estimate creation time based on token ID
        const tokenOffset = tokenId.toNumber() - earliestToken;
        const estimatedCreationTime = currentTime - (tokenOffset * msPerToken);
        const daysAgo = Math.floor((currentTime - estimatedCreationTime) / (1000 * 60 * 60 * 24));
        
        console.log(`🎯 Position ${tokenId} (Rank #${i + 1} of ${tokenIds.length}):`);
        console.log(`   Token0: ${position.token0}`);
        console.log(`   Token1: ${position.token1}`);
        console.log(`   Fee: ${position.fee} (${position.fee / 10000}%)`);
        console.log(`   Tick Range: ${position.tickLower} to ${position.tickUpper}`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   Tokens Owed: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);
        console.log(`   📅 Estimated created: ~${daysAgo} days ago`);
        console.log(`   📦 Token ID rank: #${i + 1} (lower = older)`);
        console.log();

      } catch (error) {
        console.log(`❌ Error checking position ${i}:`, error.message);
      }
    }

    console.log('📝 SUMMARY:');
    console.log(`   Earliest position: ${tokenIds[0]} (oldest)`);
    console.log(`   Latest position: ${tokenIds[tokenIds.length - 1]} (newest)`);
    console.log(`   Token ID range: ${earliestToken} to ${latestToken}`);
    console.log(`   Estimated span: ~${estimatedDaysSpan} days`);
    console.log('\n⚠️  Note: These are estimates based on token ID patterns');
    console.log('    For exact times, check BSCScan manually for each token ID');

  } catch (error) {
    console.error('❌ Error checking positions:', error.message);
  }
}

estimatePositionAges();
