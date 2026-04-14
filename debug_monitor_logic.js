require('dotenv').config();
const { ethers } = require('ethers');

// Test the exact bot monitor logic with detailed debugging
async function debugMonitorLogic() {
  console.log('🔍 DEBUGGING MONITOR LOGIC WITH DETAILED LOGGING\n');
  console.log('=' .repeat(60));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    console.log('📊 Step 1: Analyzing existing positions (like bot does)...');
    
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

    let activePositions = 0;
    let emptyPositions = 0;
    let positionsWithFees = 0;

    if (positionCount.gt(0)) {
      console.log(`\n🔍 Analyzing ${positionCount} positions...`);
      
      for (let i = 0; i < positionCount.toNumber(); i++) {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);
        
        const hasLiquidity = position.liquidity.gt(0);
        const hasFees = position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0);
        
        if (hasLiquidity) {
          activePositions++;
        } else {
          emptyPositions++;
        }
        
        if (hasFees) {
          positionsWithFees++;
        }
        
        console.log(`   Position ${tokenId}: Liquidity=${hasLiquidity}, Fees=${hasFees}`);
      }
    }

    console.log(`\n📊 Position Summary:`);
    console.log(`   Active: ${activePositions}`);
    console.log(`   Empty: ${emptyPositions}`);
    console.log(`   With fees: ${positionsWithFees}`);

    // Step 2: Check which code path the bot should take
    console.log(`\n🎯 Bot Logic Path Analysis:`);
    
    if (activePositions === 0 && positionCount.eq(0)) {
      console.log('   🆕 PATH: No positions at all - create initial position');
    } else if (activePositions === 0 && positionCount.gt(0)) {
      console.log('   🔄 PATH: All positions empty - create new position');
    } else if (positionsWithFees > 0) {
      console.log('   💰 PATH: Positions with fees - consider re-minting');
    } else {
      console.log('   📊 PATH: Active positions - monitor existing');
    }

    // Step 3: Test the exact createInitialPosition logic
    console.log(`\n🚀 Step 3: Testing createInitialPosition logic...`);
    
    if (activePositions === 0) {
      console.log('   ✅ Bot should call createInitialPosition');
      
      // Test the entry analysis like the bot does
      console.log('\n🔍 Running entry analysis...');
      
      // Check 1: Volume conditions
      const poolContract = new ethers.Contract(
        "0x172fcD41E0913e95784454622d1c3724f546f849",
        ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
        provider
      );

      const slot0 = await poolContract.slot0();
      const tick = slot0.tick;
      
      const volumeCheck = tick > -80000 && tick < -50000;
      console.log(`   1️⃣ Volume check: ${volumeCheck ? '✅ PASS' : '❌ FAIL'} (tick: ${tick})`);
      
      // Check 2: Gas
      const gasPrice = await provider.getGasPrice();
      const gasGwei = parseFloat(ethers.utils.formatUnits(gasPrice, 'gwei'));
      const gasCheck = gasGwei <= 10;
      console.log(`   2️⃣ Gas check: ${gasCheck ? '✅ PASS' : '❌ FAIL'} (${gasGwei.toFixed(2)} Gwei)`);
      
      // Check 3: Market access
      const blockNumber = await provider.getBlockNumber();
      const marketCheck = blockNumber > 0;
      console.log(`   3️⃣ Market check: ${marketCheck ? '✅ PASS' : '❌ FAIL'} (block: ${blockNumber})`);
      
      // Check 4: Asset holding (always pass for USDT/WBNB)
      console.log(`   4️⃣ Asset check: ✅ PASS (USDT/WBNB pair)`);
      
      // Check 5: Catalyst timing (now always passes)
      console.log(`   5️⃣ Catalyst check: ✅ PASS (time restriction removed)`);
      
      const allChecksPass = volumeCheck && gasCheck && marketCheck;
      console.log(`\n🎯 All entry checks: ${allChecksPass ? '✅ PASS - Should create position!' : '❌ FAIL - Cannot create position'}`);
      
      if (allChecksPass) {
        console.log('\n🚀 CONCLUSION: Bot should create position successfully!');
        console.log('   If bot is not creating position, the issue is in:');
        console.log('   - Bot not reaching this code path');
        console.log('   - Bot crashing silently');
        console.log('   - Bot not actually running');
      } else {
        console.log('\n❌ CONCLUSION: Entry checks failing - bot will not create position');
      }
    } else {
      console.log('   ❌ Bot has active positions - will not create new one');
    }

  } catch (error) {
    console.error('❌ Debug error:', error.message);
  }
}

debugMonitorLogic();
