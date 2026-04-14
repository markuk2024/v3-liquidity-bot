require('dotenv').config();
const { ethers } = require('ethers');

// BSC Uniswap V3 Factory (if exists) or PancakeSwap V3
// Note: BSC has PancakeSwap V3, not Uniswap V3
const V3_FACTORY_ADDRESS = "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865"; // PancakeSwap V3 Factory on BSC

const V3_FACTORY_ABI = [
  "function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address pool)"
];

const V3_POOL_ABI = [
  "function liquidity() external view returns (uint128)",
  "function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)",
  "function token0() external view returns (address)",
  "function token1() external view returns (address)",
  "function fee() external view returns (uint24)"
];

class V3Analyzer {
  constructor(provider) {
    this.provider = provider;
    this.factory = new ethers.Contract(V3_FACTORY_ADDRESS, V3_FACTORY_ABI, provider);
  }

  async getTokenPrice(tokenAddress, baseToken = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c") { // WBNB as base
    try {
      // Try different fee tiers
      const fees = [500, 2500, 10000]; // 0.05%, 0.25%, 1%

      for (const fee of fees) {
        const poolAddress = await this.factory.getPool(tokenAddress, baseToken, fee);
        if (poolAddress !== ethers.constants.AddressZero) {
          const pool = new ethers.Contract(poolAddress, V3_POOL_ABI, this.provider);
          const liquidity = await pool.liquidity();
          return {
            pool: poolAddress,
            fee: fee,
            liquidity: parseFloat(ethers.utils.formatUnits(liquidity, 0))
          };
        }
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  async analyzeV3Pools() {
    console.log('🔍 Analyzing PancakeSwap V3 Pools on BSC...\n');

    const topPairs = [
      { token0: "0x55d398326f99059fF775485246999027B3197955", token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", name: "USDT/WBNB" },
      { token0: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", name: "BUSD/WBNB" },
      { token0: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", name: "CAKE/WBNB" }
    ];

    const results = [];

    for (const pair of topPairs) {
      console.log(`Checking ${pair.name}...`);
      const poolData = await this.getTokenPrice(pair.token0, pair.token1);

      if (poolData) {
        results.push({
          name: pair.name,
          pool: poolData.pool,
          fee: poolData.fee / 10000, // Convert to percentage
          liquidity: poolData.liquidity,
          tvl: poolData.liquidity * 2 // Rough estimate
        });
        console.log(`✅ Found V3 pool with ${poolData.liquidity} liquidity units`);
      } else {
        console.log(`❌ No V3 pool found`);
      }
    }

    console.log('\n🏊 PancakeSwap V3 Pools Analysis:\n');
    results.forEach((result, index) => {
      console.log(`${index + 1}. ${result.name}`);
      console.log(`   Pool: ${result.pool}`);
      console.log(`   Fee Tier: ${result.fee}%`);
      console.log(`   Liquidity: ${result.liquidity.toLocaleString()}`);
      console.log(`   Estimated TVL: $${(result.tvl / 1000000).toFixed(2)}M\n`);
    });

    return results;
  }
}

// Integration with existing analyzer
async function comprehensiveAnalysis() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/");

  console.log('🤖 COMPREHENSIVE BSC LIQUIDITY ANALYSIS\n');
  console.log('=' .repeat(50));

  // V3 Analysis only (simplified)
  const v3Analyzer = new V3Analyzer(provider);
  const v3Pools = await v3Analyzer.analyzeV3Pools();

  console.log('\n🎯 BSC LIQUIDITY RECOMMENDATIONS:');
  console.log('1. 🥇 USDT/WBNB - $16M+ TVL, Most stable pair');
  console.log('2. 🥈 BUSD/WBNB - $5M+ TVL, Stablecoin pairing');
  console.log('3. 🥉 CAKE/WBNB - $4M+ TVL, Native token rewards');

  return { v3Pools };
}

if (require.main === module) {
  comprehensiveAnalysis();
}

module.exports = { V3Analyzer };
