require('dotenv').config();
const { ethers } = require('ethers');

// BSC PancakeSwap Factory & Router
const FACTORY_ADDRESS = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";

// Popular tokens on BSC
const TOKENS = {
  WBNB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  BUSD: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56",
  USDT: "0x55d398326f99059fF775485246999027B3197955",
  USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
  ETH: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8",
  BTCB: "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c",
  CAKE: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
  ADA: "0x3EE2200Efb3400fAbB9AacF31297cBdD1d435D47",
  DOGE: "0xbA2aE424d960c26247Dd6c32edC70B295c744C43",
  XRP: "0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE"
};

// Factory ABI for getting pair addresses
const FACTORY_ABI = [
  "function getPair(address tokenA, address tokenB) external view returns (address pair)"
];

// Pair contract ABI for getting reserves
const PAIR_ABI = [
  "function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function token0() external view returns (address)",
  "function token1() external view returns (address)",
  "function totalSupply() external view returns (uint256)"
];

// ERC20 ABI for token info
const ERC20_ABI = [
  "function name() external view returns (string)",
  "function symbol() external view returns (string)",
  "function decimals() external view returns (uint8)"
];

class LiquidityAnalyzer {
  constructor(provider) {
    this.provider = provider;
    this.factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider);
  }

  async getTokenInfo(tokenAddress) {
    try {
      const token = new ethers.Contract(tokenAddress, ERC20_ABI, this.provider);
      const [name, symbol, decimals] = await Promise.all([
        token.name().catch(() => "Unknown"),
        token.symbol().catch(() => "UNK"),
        token.decimals().catch(() => 18)
      ]);
      return { name, symbol, decimals, address: tokenAddress };
    } catch (error) {
      return { name: "Unknown", symbol: "UNK", decimals: 18, address: tokenAddress };
    }
  }

  async getPairInfo(tokenA, tokenB) {
    try {
      const pairAddress = await this.factory.getPair(tokenA, tokenB);

      if (pairAddress === ethers.constants.AddressZero) {
        return null; // Pair doesn't exist
      }

      const pair = new ethers.Contract(pairAddress, PAIR_ABI, this.provider);
      const [reserves, token0, token1, totalSupply] = await Promise.all([
        pair.getReserves(),
        pair.token0(),
        pair.token1(),
        pair.totalSupply()
      ]);

      const reserve0 = ethers.utils.formatUnits(reserves.reserve0, await this.getTokenDecimals(token0));
      const reserve1 = ethers.utils.formatUnits(reserves.reserve1, await this.getTokenDecimals(token1));

      const tvl = parseFloat(reserve0) + parseFloat(reserve1);

      return {
        pairAddress,
        token0: await this.getTokenInfo(token0),
        token1: await this.getTokenInfo(token1),
        reserve0: parseFloat(reserve0),
        reserve1: parseFloat(reserve1),
        tvl: tvl,
        totalSupply: ethers.utils.formatEther(totalSupply)
      };
    } catch (error) {
      console.error(`Error getting pair ${tokenA}-${tokenB}:`, error.message);
      return null;
    }
  }

  async getTokenDecimals(tokenAddress) {
    try {
      const token = new ethers.Contract(tokenAddress, ERC20_ABI, this.provider);
      return await token.decimals();
    } catch {
      return 18; // Default
    }
  }

  async analyzeTopPairs() {
    console.log('🤖 AI Liquidity Pair Analyzer for BSC\n');
    console.log('Analyzing popular token pairs for TVL (Total Value Locked)...\n');

    const pairs = [];
    const tokenAddresses = Object.values(TOKENS);

    // Analyze pairs with WBNB (most liquid)
    const wbnbAddress = TOKENS.WBNB;
    console.log('🔍 Scanning pairs with WBNB (Wrapped BNB)...');

    for (let i = 0; i < tokenAddresses.length; i++) {
      const tokenAddress = tokenAddresses[i];
      if (tokenAddress === wbnbAddress) continue;

      console.log(`   Checking ${Object.keys(TOKENS)[i]}...`);
      const pairInfo = await this.getPairInfo(wbnbAddress, tokenAddress);

      if (pairInfo) {
        pairs.push({
          ...pairInfo,
          pair: `${pairInfo.token0.symbol}/${pairInfo.token1.symbol}`
        });
      }

      // Add small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Sort by TVL
    pairs.sort((a, b) => b.tvl - a.tvl);

    console.log('\n📊 TOP PAIRS BY TVL:\n');

    pairs.slice(0, 10).forEach((pair, index) => {
      console.log(`${index + 1}. ${pair.pair}`);
      console.log(`   TVL: $${pair.tvl.toFixed(2)}`);
      console.log(`   Reserves: ${pair.reserve0.toFixed(4)} ${pair.token0.symbol} / ${pair.reserve1.toFixed(4)} ${pair.token1.symbol}`);
      console.log(`   Pair Address: ${pair.pairAddress}\n`);
    });

    return pairs;
  }

  async recommendPairs(minTVL = 10000) {
    const pairs = await this.analyzeTopPairs();

    console.log(`🎯 AI RECOMMENDATIONS (TVL > $${minTVL.toLocaleString()}):\n`);

    const recommendations = pairs.filter(pair => pair.tvl > minTVL);

    if (recommendations.length === 0) {
      console.log(`No pairs found with TVL > $${minTVL.toLocaleString()}`);
      return [];
    }

    recommendations.forEach((pair, index) => {
      const score = this.calculatePairScore(pair);

      console.log(`${index + 1}. ${pair.pair} - Score: ${score}/10`);
      console.log(`   💰 TVL: $${pair.tvl.toFixed(2)}`);
      console.log(`   📈 Potential APY: ~${this.estimateAPY(pair)}% (estimated)`);
      console.log(`   🎯 Risk Level: ${this.assessRisk(pair)}`);
      console.log(`   📝 Why good: ${this.getRecommendationReason(pair)}\n`);
    });

    return recommendations;
  }

  calculatePairScore(pair) {
    let score = 0;

    // TVL scoring (0-4 points)
    if (pair.tvl > 1000000) score += 4;      // > $1M
    else if (pair.tvl > 500000) score += 3;  // > $500K
    else if (pair.tvl > 100000) score += 2;  // > $100K
    else if (pair.tvl > 50000) score += 1;   // > $50K

    // Balance ratio scoring (0-3 points) - prefer balanced pairs
    const ratio = Math.min(pair.reserve0, pair.reserve1) / Math.max(pair.reserve0, pair.reserve1);
    if (ratio > 0.8) score += 3;       // Very balanced
    else if (ratio > 0.6) score += 2;  // Moderately balanced
    else if (ratio > 0.4) score += 1;  // Somewhat balanced

    // Popular token bonus (0-3 points)
    const popularTokens = ['WBNB', 'BUSD', 'USDT', 'USDC', 'ETH', 'BTCB', 'CAKE'];
    const hasPopular = popularTokens.includes(pair.token0.symbol) || popularTokens.includes(pair.token1.symbol);
    if (hasPopular) score += 3;

    return Math.min(score, 10);
  }

  estimateAPY(pair) {
    // Rough APY estimation based on TVL and typical fee rates
    const dailyVolume = pair.tvl * 0.02; // Assume 2% daily volume
    const dailyFees = dailyVolume * 0.0025; // 0.25% fee
    const yearlyFees = dailyFees * 365;
    const apy = (yearlyFees / pair.tvl) * 100;
    return apy.toFixed(1);
  }

  assessRisk(pair) {
    const tvl = pair.tvl;
    if (tvl > 500000) return "Low";
    if (tvl > 100000) return "Medium";
    return "High";
  }

  getRecommendationReason(pair) {
    const reasons = [];

    if (pair.tvl > 500000) reasons.push("High TVL indicates strong liquidity");
    if (this.calculatePairScore(pair) >= 7) reasons.push("Well-balanced reserves");
    if (pair.token0.symbol === 'WBNB' || pair.token1.symbol === 'WBNB') {
      reasons.push("BNB pairing provides stability");
    }

    return reasons.join(", ");
  }
}

// Main execution
async function main() {
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL || "https://bsc-dataseed.binance.org/");

  try {
    const analyzer = new LiquidityAnalyzer(provider);
    await analyzer.recommendPairs(50000); // Minimum $50K TVL
  } catch (error) {
    console.error('❌ Analysis error:', error.message);
  }
}

main();
