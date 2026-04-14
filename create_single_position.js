require('dotenv').config();
const { ethers } = require('ethers');

// Create ONE completely fresh V3 position
async function createFreshV3Position() {
  console.log('🆕 CREATING ONE FRESH V3 POSITION\n');
  console.log('=' .repeat(40));

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`👤 Wallet: ${wallet.address}\n`);

  try {
    // Check current token balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    const wbnbAmount = parseFloat(ethers.utils.formatEther(wbnbBal));
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBal, 18));

    console.log('💰 Current token balances:');
    console.log(`   WBNB: ${wbnbAmount.toFixed(6)}`);
    console.log(`   USDT: ${usdtAmount.toFixed(2)}\n`);

    if (wbnbAmount < 0.0001 || usdtAmount < 0.01) {
      console.log('❌ Insufficient tokens for new position');
      console.log('💡 Need at least 0.0001 WBNB and 0.01 USDT');
      return;
    }

    // Get current price
    const pool = new ethers.Contract(
      "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
      ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
      provider
    );
    const slot0 = await pool.slot0();
    const currentPrice = Math.pow(1.0001, slot0[1]);

    console.log('📊 Current market:');
    console.log(`   USDT/WBNB Price: ${currentPrice.toFixed(6)}`);
    console.log(`   Current Tick: ${slot0[1]}\n`);

    // Calculate ±5% range
    const rangePercent = 5; // 5% each way = 10% total
    const minPrice = currentPrice * (1 - rangePercent/100);
    const maxPrice = currentPrice * (1 + rangePercent/100);

    console.log('🎯 Position parameters:');
    console.log(`   Range: ±${rangePercent}% (${(rangePercent*2).toFixed(1)}% total width)`);
    console.log(`   Min Price: ${minPrice.toFixed(6)}`);
    console.log(`   Max Price: ${maxPrice.toFixed(6)}`);
    console.log(`   Fee Tier: 0.05% (500)\n`);

    // Use 50% of available tokens
    const wbnbToUse = wbnbAmount * 0.5;
    const usdtToUse = usdtAmount * 0.5;

    console.log('💰 Position size:');
    console.log(`   WBNB: ${wbnbToUse.toFixed(6)} (50% of available)`);
    console.log(`   USDT: ${usdtToUse.toFixed(2)} (50% of available)\n`);

    console.log('🏊 CREATING FRESH V3 POSITION...');

    // Create position with explicit parameters
    const tokenId = await manager.createPosition(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      ethers.utils.parseUnits(usdtToUse.toString(), 18),
      ethers.utils.parseEther(wbnbToUse.toString()),
      500, // 0.05% fee tier
      10  // ±5% range width
    );

    console.log(`\n✅ SUCCESS! Position created!`);
    console.log(`🏷️  Token ID: ${tokenId}`);
    console.log(`📊 Range: ${minPrice.toFixed(6)} - ${maxPrice.toFixed(6)}`);
    console.log(`💰 Invested: ${wbnbToUse.toFixed(6)} WBNB + ${usdtToUse.toFixed(2)} USDT`);
    console.log(`📈 Fee Tier: 0.05%\n`);

    // Verify the position was created with liquidity
    console.log('🔍 VERIFYING POSITION...');
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      ["function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"],
      provider
    );

    const position = await positionManager.positions(tokenId);
    const liquidity = parseFloat(ethers.utils.formatEther(position.liquidity));

    console.log(`💧 Liquidity: ${liquidity.toFixed(6)}`);
    console.log(`📍 Status: ${slot0[1] >= position.tickLower && slot0[1] <= position.tickUpper ? '✅ IN RANGE' : '❌ OUT OF RANGE'}\n`);

    if (liquidity > 0) {
      console.log('🎉 POSITION SUCCESSFULLY CREATED WITH ACTIVE LIQUIDITY!');
      console.log('\n🚀 READY TO MONITOR:');
      console.log('node simple_monitor.js  # Start monitoring');
      console.log('node monitor_my_positions.js  # Detailed status\n');
    } else {
      console.log('⚠️ POSITION CREATED BUT NO LIQUIDITY - CHECK TRANSACTION');
    }

  } catch (error) {
    console.error('❌ Position creation failed:', error.message);
  }
}

createFreshV3Position();
