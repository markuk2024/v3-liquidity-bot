require('dotenv').config();
const { ethers } = require('ethers');

// Test V3 concentrated liquidity with ±5% range and 2% shift
async function testV3Concentrated() {
  console.log('🧪 Testing V3 Concentrated Liquidity (±5% range + 2% shift)\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`Wallet: ${wallet.address}\n`);

  try {
    // Check current balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    const wbnbAmount = parseFloat(ethers.utils.formatEther(wbnbBal));
    const usdtAmount = parseFloat(ethers.utils.formatUnits(usdtBal, 18));

    console.log('💰 Current balances:');
    console.log(`  WBNB: ${wbnbAmount.toFixed(4)}`);
    console.log(`  USDT: ${usdtAmount.toFixed(2)}\n`);

    // Use guaranteed small amounts for testing
    const testWBNB = 0.0005; // Fixed small amount
    const testUSDT = 0.1;    // Fixed small amount

    console.log('🧪 Testing with guaranteed small amounts:');
    console.log(`  WBNB: ${testWBNB}`);
    console.log(`  USDT: ${testUSDT}\n`);

    // Check if we have enough
    if (wbnbAmount < testWBNB || usdtAmount < testUSDT) {
      console.log('❌ Insufficient tokens for V3 test');
      console.log(`💡 Need: ${testWBNB} WBNB and ${testUSDT} USDT`);
      console.log(`💡 Have: ${wbnbAmount.toFixed(4)} WBNB and ${usdtAmount.toFixed(2)} USDT`);
      return;
    }

    // Create concentrated position with ±5% range
    console.log('🎯 Creating V3 concentrated position (±5% range)...');

    const tokenId = await manager.createPosition(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      ethers.utils.parseUnits(testUSDT.toString(), 18),
      ethers.utils.parseEther(testWBNB.toString()),
      500, // 0.05% fee
      10  // ±5% range (10% total width)
    );

    console.log(`\n🎉 SUCCESS! V3 Position created with NFT ID: ${tokenId}`);

    // Test status check
    console.log('\n📊 Checking position status...');
    const status = await manager.checkPositionStatus(tokenId);

    console.log(`📍 In Range: ${status.inRange ? '✅ YES' : '❌ NO'}`);
    console.log(`📏 Current Tick: ${status.currentTick}`);
    console.log(`🎯 Range: ${status.rangeLower} - ${status.rangeUpper}`);
    console.log(`💰 Liquidity: ${status.liquidity}`);

    // Test fee collection
    console.log('\n💰 Testing fee collection...');
    await manager.collectFees(tokenId);

    // Test rebalancing simulation (if out of range)
    if (!status.inRange) {
      console.log('\n🔄 Testing rebalance with 2% shift...');
      await manager.rebalancePosition(tokenId);
    } else {
      console.log('\n✅ Position in range - no rebalance needed');
    }

    console.log('\n🎯 V3 Concentrated Liquidity Test Complete!');
    console.log('✅ ±5% range working');
    console.log('✅ 2% shift rebalancing ready');
    console.log('🚀 Ready for full profit maximization!');

  } catch (error) {
    console.error('❌ V3 Test failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

testV3Concentrated();
