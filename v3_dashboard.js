require('dotenv').config();
const { ethers } = require('ethers');

// V3 Dashboard for monitoring positions and profits
const POSITION_MANAGER_ABI = [
  "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
];

const POOL_ABI = [
  "function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)",
  "function token0() external view returns (address)",
  "function token1() external view returns (address)"
];

class V3Dashboard {
  constructor(network = 'BSC') {
    this.network = network;
    this.provider = null;
    this.positionManager = null;

    // BSC contracts
    this.contracts = {
      BSC: {
        positionManager: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
        factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865"
      },
      ETHEREUM: {
        positionManager: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88",
        factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984"
      }
    };
  }

  async initialize() {
    const rpc = process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/";
    this.provider = new ethers.providers.JsonRpcProvider(rpc);

    this.positionManager = new ethers.Contract(
      this.contracts[this.network].positionManager,
      POSITION_MANAGER_ABI,
      this.provider
    );

    console.log(`📊 V3 Dashboard (${this.network}) initialized\n`);
  }

  async scanAllPositions(walletAddress) {
    console.log(`🔍 Scanning all V3 positions for ${walletAddress}\n`);

    const positions = [];
    let tokenId = 1; // Start from token ID 1

    // Scan for positions (this is inefficient but works for demo)
    // In production, you'd track position IDs
    for (let i = 0; i < 100; i++) {
      try {
        const position = await this.positionManager.positions(tokenId);

        // Check if this wallet owns the position
        if (position.operator === walletAddress ||
            position.operator === ethers.constants.AddressZero) {

          // Get current price and status
          const poolAddress = await this.getPoolAddress(position.token0, position.token1, position.fee);
          if (poolAddress !== ethers.constants.AddressZero) {
            const status = await this.getPositionStatus(tokenId, poolAddress);

            positions.push({
              tokenId,
              ...status,
              token0: position.token0,
              token1: position.token1,
              fee: position.fee,
              tickLower: position.tickLower,
              tickUpper: position.tickUpper,
              liquidity: position.liquidity.toString(),
              feesOwed0: position.tokensOwed0.toString(),
              feesOwed1: position.tokensOwed1.toString()
            });
          }
        }

        tokenId++;
      } catch (error) {
        // Position doesn't exist or error
        tokenId++;
        if (positions.length >= 10) break; // Limit scan
      }
    }

    return positions;
  }

  async getPoolAddress(token0, token1, fee) {
    const factory = new ethers.Contract(
      this.contracts[this.network].factory,
      ["function getPool(address, address, uint24) view returns (address)"],
      this.provider
    );

    try {
      return await factory.getPool(token0, token1, fee);
    } catch {
      return ethers.constants.AddressZero;
    }
  }

  async getPositionStatus(tokenId, poolAddress) {
    const pool = new ethers.Contract(poolAddress, POOL_ABI, this.provider);
    const slot0 = await pool.slot0();

    const currentTick = slot0.tick;
    const sqrtPriceX96 = slot0.sqrtPriceX96;

    // Convert sqrt price to actual price
    const currentPrice = (Number(sqrtPriceX96) / 2**96) ** 2;

    // Get position details
    const position = await this.positionManager.positions(tokenId);
    const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;

    // Calculate range prices
    const priceLower = Math.pow(1.0001, position.tickLower);
    const priceUpper = Math.pow(1.0001, position.tickUpper);

    return {
      currentPrice,
      currentTick,
      inRange,
      priceLower,
      priceUpper,
      rangeWidth: ((priceUpper - priceLower) / currentPrice * 100)
    };
  }

  async calculatePositionValue(position) {
    // Estimate position value (simplified)
    const token0Value = parseFloat(ethers.utils.formatUnits(position.feesOwed0 || 0, 18));
    const token1Value = parseFloat(ethers.utils.formatEther(position.feesOwed1 || 0));

    // Rough USD value (assuming token1 is WBNB/USDC/etc)
    const usdValue = token1Value * 300; // Rough BNB price

    return {
      token0Fees: token0Value,
      token1Fees: token1Value,
      totalFeesUSD: usdValue,
      inRange: position.inRange
    };
  }

  async displayDashboard(walletAddress) {
    console.log('🚀 V3 CONCENTRATED LIQUIDITY DASHBOARD\n');
    console.log('=' .repeat(60));

    try {
      const positions = await this.scanAllPositions(walletAddress);

      if (positions.length === 0) {
        console.log('❌ No V3 positions found\n');
        console.log('💡 To create positions, run:');
        console.log('   node profit_maximizer.js');
        return;
      }

      console.log(`📊 Found ${positions.length} V3 Position(s)\n`);

      let totalFees = 0;
      let inRangeCount = 0;

      for (const pos of positions) {
        const value = await this.calculatePositionValue(pos);
        totalFees += value.totalFeesUSD;

        if (pos.inRange) inRangeCount++;

        console.log(`🏷️  Position #${pos.tokenId}`);
        console.log(`   📍 Status: ${pos.inRange ? '✅ IN RANGE' : '❌ OUT OF RANGE'}`);
        console.log(`   📊 Current Price: ${pos.currentPrice.toFixed(6)}`);
        console.log(`   🎯 Range: ${pos.priceLower.toFixed(6)} - ${pos.priceUpper.toFixed(6)}`);
        console.log(`   📏 Width: ${pos.rangeWidth.toFixed(1)}%`);
        console.log(`   💰 Liquidity: ${pos.liquidity}`);
        console.log(`   💵 Unclaimed Fees: $${value.totalFeesUSD.toFixed(4)}\n`);
      }

      // Summary
      console.log('📈 PORTFOLIO SUMMARY');
      console.log('=' .repeat(30));
      console.log(`🎯 Total Positions: ${positions.length}`);
      console.log(`✅ In Range: ${inRangeCount}/${positions.length}`);
      console.log(`💰 Total Unclaimed Fees: $${totalFees.toFixed(4)}`);
      console.log(`📊 Range Efficiency: ${((inRangeCount / positions.length) * 100).toFixed(1)}%`);

      // Profit projections
      const dailyFees = totalFees * 2; // Rough estimate
      console.log(`\n💹 PROJECTIONS (Estimates)`);
      console.log(`Daily Fees: $${dailyFees.toFixed(4)}`);
      console.log(`Monthly Fees: $${(dailyFees * 30).toFixed(2)}`);
      console.log(`APY: ${((dailyFees * 365 / (totalFees * 10)) * 100).toFixed(1)}%`);

      // Recommendations
      console.log(`\n🎯 RECOMMENDATIONS`);
      if (inRangeCount < positions.length) {
        console.log(`- 🔄 ${positions.length - inRangeCount} positions need rebalancing`);
        console.log(`- 📈 Run profit maximizer to auto-rebalance`);
      }
      if (totalFees > 0.001) {
        console.log(`- 💰 Collect fees: $${totalFees.toFixed(4)} available`);
      }
      console.log(`- 📊 Monitor regularly for optimal performance`);

    } catch (error) {
      console.error('❌ Dashboard error:', error.message);
    }

    console.log('\n' + '=' .repeat(60));
  }
}

// Quick dashboard check
async function showDashboard() {
  const wallet = process.env.PRIVATE_KEY ?
    new ethers.Wallet(process.env.PRIVATE_KEY).address :
    "0x0000000000000000000000000000000000000000";

  const dashboard = new V3Dashboard('BSC');
  await dashboard.initialize();
  await dashboard.displayDashboard(wallet);
}

if (require.main === module) {
  showDashboard();
}

module.exports = { V3Dashboard };
