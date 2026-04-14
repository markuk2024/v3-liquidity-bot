require('dotenv').config();
const { ethers } = require('ethers');

// Test the exact bot logic flow
async function debugBotExecution() {
  console.log('🔍 DEBUGGING BOT EXECUTION FLOW\n');
  console.log('=' .repeat(50));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    // Step 1: Check positions (like bot does)
    console.log('📊 Step 1: Checking positions...');
    
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
      ],
      provider
    );

    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(`   Total positions: ${positionCount}`);

    if (positionCount.eq(0)) {
      console.log('   🆕 No positions - should create initial position');
    } else {
      // Check if all are empty
      let activePositions = 0;
      let emptyPositions = 0;

      for (let i = 0; i < positionCount.toNumber(); i++) {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);
        
        if (position.liquidity.gt(0)) {
          activePositions++;
          console.log(`   ✅ Position ${tokenId}: ACTIVE (${position.liquidity.toString()} liquidity)`);
        } else {
          emptyPositions++;
          console.log(`   ❌ Position ${tokenId}: EMPTY (0 liquidity)`);
        }
      }

      console.log(`   Active: ${activePositions}, Empty: ${emptyPositions}`);
      
      if (activePositions === 0 && emptyPositions > 0) {
        console.log('   🔄 All positions empty - should create new position');
      }
    }

    // Step 2: Test V3LiquidityManager initialization
    console.log('\n🔧 Step 2: Testing V3LiquidityManager...');
    
    try {
      // Import and test the manager
      const { V3LiquidityManager } = require('./v3_concentrated_bot');
      const manager = new V3LiquidityManager('BSC');
      
      console.log('   ✅ V3LiquidityManager class imported');
      
      await manager.initialize();
      console.log('   ✅ V3LiquidityManager initialized');
      
      // Test createPosition method exists
      if (typeof manager.createPosition === 'function') {
        console.log('   ✅ createPosition method exists');
      } else {
        console.log('   ❌ createPosition method missing');
      }
      
      // Step 3: Test actual position creation
      console.log('\n🚀 Step 3: Testing actual position creation...');
      
      const amount0 = ethers.utils.parseUnits('20', 18);
      const amount1 = ethers.utils.parseEther('0.02');
      
      console.log(`   Amount0: ${ethers.utils.formatUnits(amount0, 18)} USDT`);
      console.log(`   Amount1: ${ethers.utils.formatEther(amount1)} WBNB`);
      
      try {
        const tokenId = await manager.createPosition(
          "0x55d398326f99059fF775485246999027B3197955", // USDT
          "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
          amount0,
          amount1,
          100, // 0.01% fee
          { lowerPercent: 5, upperPercent: 5 } // Range width
        );
        
        console.log(`   🎉 SUCCESS! Position created: ${tokenId}`);
        console.log('   🚀 Bot should work now!');
        
      } catch (createError) {
        console.log('   ❌ Position creation failed:');
        console.log(`   Error: ${createError.message}`);
        
        if (createError.stack) {
          console.log('   Stack trace:');
          console.log(createError.stack.split('\n').slice(0, 5).join('\n'));
        }
      }
      
    } catch (managerError) {
      console.log(`   ❌ Manager error: ${managerError.message}`);
    }

  } catch (error) {
    console.error('❌ Debug error:', error.message);
  }
}

debugBotExecution();
