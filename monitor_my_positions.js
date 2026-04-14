require('dotenv').config();
const { ethers } = require('ethers');

// Monitor YOUR V3 positions and provide rebalancing recommendations
async function monitorMyPositions() {
  console.log('📊 V3 POSITION MONITOR - YOUR WALLET\n');
  console.log('=' .repeat(50));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  console.log(`👤 Wallet: ${wallet.address}`);
  console.log(`⏰ ${new Date().toLocaleString()}\n`);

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
    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`🎯 YOUR V3 POSITIONS: ${positionCount}\n`);

    if (positionCount === 0) {
      console.log('❌ No V3 positions found');
      console.log('💡 Run: node profit_maximizer.js');
      return;
    }

    let totalFees = 0;
    let inRangeCount = 0;
    let needsRebalance = 0;

    // Get current USDT/WBNB price
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );

    const slot0 = await pool.slot0();
    const currentTick = slot0[1];
    const currentPrice = Math.pow(1.0001, currentTick);

    console.log(`📊 CURRENT MARKET:`);
    console.log(`   USDT/WBNB Price: ${currentPrice.toFixed(6)}`);
    console.log(`   Current Tick: ${currentTick}\n`);

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        // Skip positions with no active liquidity (effectively removed)
        if (position.liquidity.eq(0)) {
          continue;
        }

        const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
        if (inRange) inRangeCount++;
        else needsRebalance++;

        // Calculate range percentage
        const priceLower = Math.pow(1.0001, position.tickLower);
        const priceUpper = Math.pow(1.0001, position.tickUpper);
        const rangeWidth = ((priceUpper - priceLower) / currentPrice * 100);

        // Calculate fees
        const fee0 = parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
        const fee1 = parseFloat(ethers.utils.formatEther(position.tokensOwed1));
        const feesUSD = fee1 * 300; // Rough WBNB to USD conversion
        totalFees += feesUSD;

        console.log(`🏷️  Position ${tokenId.toString()}`);
        console.log(`   📍 Status: ${inRange ? '✅ IN RANGE' : '❌ OUT OF RANGE'}`);
        console.log(`   📊 Range: ${priceLower.toFixed(6)} - ${priceUpper.toFixed(6)} (${rangeWidth.toFixed(1)}% width)`);
        console.log(`   🎯 Ticks: ${position.tickLower} - ${position.tickUpper}`);
        console.log(`   💰 Liquidity: ${ethers.utils.formatEther(position.liquidity)}`);
        console.log(`   💵 Fees: ${fee0.toFixed(6)} USDT + ${fee1.toFixed(6)} WBNB ($${feesUSD.toFixed(4)})`);
        console.log(`   📈 Fee Tier: ${position.fee / 10000}%\n`);
      } catch (error) {
        console.log(`   ❌ Error checking position ${i}:`, error.message);
      }
    }

    console.log('📈 PORTFOLIO SUMMARY');
    console.log('=' .repeat(25));
    console.log(`🎯 Total Positions: ${positionCount}`);
    console.log(`✅ In Range: ${inRangeCount}/${positionCount} (${(inRangeCount/positionCount*100).toFixed(1)}%)`);
    console.log(`❌ Needs Rebalance: ${needsRebalance}`);
    console.log(`💰 Total Fees: $${totalFees.toFixed(4)}`);
    console.log(`📊 Range Efficiency: ${(inRangeCount/positionCount*100).toFixed(1)}%`);

    // Recommendations
    console.log('\n🎯 RECOMMENDATIONS:');
    if (needsRebalance > 0) {
      console.log(`   🔄 ${needsRebalance} positions need rebalancing`);
      console.log(`   💡 Run: node profit_maximizer.js (auto-rebalance)`);
    }
    if (totalFees > 0.001) {
      console.log(`   💰 $${totalFees.toFixed(4)} in fees available`);
      console.log(`   💡 Collect via PancakeSwap V3 interface`);
    }
    if (inRangeCount === positionCount) {
      console.log(`   ✅ All positions optimized - keep monitoring!`);
    }

    console.log('\n⏰ Next check recommended: 2-4 hours');
    console.log('💡 Run: node monitor_my_positions.js');

  } catch (error) {
    console.error('❌ Monitor error:', error.message);
  }

  console.log('\n' + '=' .repeat(50));
}

monitorMyPositions();
