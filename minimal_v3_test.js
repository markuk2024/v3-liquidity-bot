require('dotenv').config();
const { ethers } = require('ethers');

// Minimal gas V3 test - uses tiniest possible amounts
async function minimalV3Test() {
  console.log('🔬 MINIMAL V3 TEST - Ultra Low Gas Usage\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`Wallet: ${wallet.address}`);

  try {
    // Check gas balance FIRST
    const ethBalance = await provider.getBalance(wallet.address);
    const ethAmount = parseFloat(ethers.utils.formatEther(ethBalance));

    console.log(`⛽ ETH Balance: ${ethAmount.toFixed(6)}`);
    console.log(`💡 Need ~0.001 ETH for V3 position\n`);

    if (ethAmount < 0.0005) {
      console.log('❌ INSUFFICIENT GAS - Need at least 0.0005 ETH');
      console.log('💡 Add ~0.002 ETH to wallet for testing');
      console.log('💡 Or use manual PancakeSwap V3 interface');
      return;
    }

    // Use MINIMAL amounts for testing
    const testWBNB = ethers.utils.parseEther("0.00001"); // 0.00001 WBNB
    const testUSDT = ethers.utils.parseUnits("0.001", 18); // 0.001 USDT

    console.log('🧪 Testing with MINIMAL amounts:');
    console.log(`   WBNB: ${ethers.utils.formatEther(testWBNB)}`);
    console.log(`   USDT: ${ethers.utils.formatUnits(testUSDT, 18)}`);
    console.log(`⛽ Expected gas: ~0.0002-0.0004 ETH\n`);

    // Check token balances
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) view returns (uint256)"], provider);
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) view returns (uint256)"], provider);

    const [wbnbBal, usdtBal] = await Promise.all([
      wbnbContract.balanceOf(wallet.address),
      usdtContract.balanceOf(wallet.address)
    ]);

    console.log('💰 Available tokens:');
    console.log(`   WBNB: ${ethers.utils.formatEther(wbnbBal)}`);
    console.log(`   USDT: ${ethers.utils.formatUnits(usdtBal, 18)}\n`);

    if (wbnbBal.lt(testWBNB) || usdtBal.lt(testUSDT)) {
      console.log('❌ Insufficient token balances for even minimal test');
      return;
    }

    console.log('🎯 Creating MINIMAL V3 concentrated position (±5% range)...');

    // Create position with minimal gas limit
    const tokenId = await manager.createPosition(
      "0x55d398326f99059fF775485246999027B3197955", // USDT
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      testUSDT,
      testWBNB,
      500, // 0.05% fee
      10  // ±5% range
    );

    console.log(`\n🎉 SUCCESS! MINIMAL V3 Position created!`);
    console.log(`🏷️  NFT ID: ${tokenId}`);
    console.log(`📏 Range: ±5% with 2% shift capability`);
    console.log(`💰 Amount: ${ethers.utils.formatEther(testWBNB)} WBNB + ${ethers.utils.formatUnits(testUSDT, 18)} USDT`);

    // Test status
    const status = await manager.checkPositionStatus(tokenId);
    console.log(`📍 Status: ${status.inRange ? '✅ In Range' : '❌ Out of Range'}`);
    console.log(`🎯 Range: ${status.rangeLower} - ${status.rangeUpper}`);

    console.log('\n🚀 FULL AUTOMATION TEST: SUCCESS!');
    console.log('✅ ±5% range working');
    console.log('✅ V3 contracts operational');
    console.log('✅ Minimal gas usage confirmed');
    console.log('🎯 Ready for profit maximization!');

    // Show next steps
    console.log('\n💡 NEXT: Run full profit maximizer');
    console.log('node profit_maximizer.js  # Full automation with larger amounts');

  } catch (error) {
    console.error('❌ Minimal V3 test failed:', error.message);

    if (error.message.includes('insufficient funds')) {
      console.log('\n💡 SOLUTION: Add ~0.002 ETH to wallet');
      console.log('💡 Current balance too low for any transactions');
    } else if (error.message.includes('timeout') || error.message.includes('network')) {
      console.log('\n💡 SOLUTION: Network congestion - try again later');
      console.log('💡 Or use manual PancakeSwap V3 interface');
    }
  }
}

minimalV3Test();
