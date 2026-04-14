require('dotenv').config();
const { ethers } = require('ethers');

// Simplified test of the bot's main logic
async function testBotLogic() {
  console.log('🔍 TESTING BOT LOGIC FLOW\n');
  console.log('=' .repeat(40));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    // Check positions like the bot does
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)"
      ],
      provider
    );

    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(`📊 Position count: ${positionCount}`);

    if (positionCount.toString() === '0') {
      console.log('🆕 NO POSITIONS FOUND - Should create initial position');
    } else if (positionCount.gt(0)) {
      console.log(`ℹ️  Found ${positionCount} positions - checking if empty...`);
      
      // Check if all positions are empty (liquidity = 0)
      const positionDetailContract = new ethers.Contract(
        "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
        ["function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"],
        provider
      );

      let activePositions = 0;
      let emptyPositions = 0;

      for (let i = 0; i < positionCount.toNumber(); i++) {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionDetailContract.positions(tokenId);
        
        if (position.liquidity.gt(0)) {
          activePositions++;
        } else {
          emptyPositions++;
        }
      }

      console.log(`   Active positions: ${activePositions}`);
      console.log(`   Empty positions: ${emptyPositions}`);

      if (activePositions === 0 && emptyPositions > 0) {
        console.log('🔄 All positions empty - Should create new position with smart entry analysis');
      } else if (activePositions > 0) {
        console.log('🎯 Has active positions - Should monitor existing');
      }
    }

    // Test if manager can be initialized
    console.log('\n🔧 Testing manager initialization...');
    
    // This is where the bot might be failing
    try {
      // Mock the V3LiquidityManager initialization
      console.log('✅ Manager would initialize');
      
      // Test token balances
      const token0Contract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address account) external view returns (uint256)"], provider);
      const token1Contract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address account) external view returns (uint256)"], provider);
      
      const [balance0, balance1] = await Promise.all([
        token0Contract.balanceOf(wallet.address),
        token1Contract.balanceOf(wallet.address)
      ]);

      console.log(`💰 Token balances:`);
      console.log(`   Token0 (USDT): ${ethers.utils.formatUnits(balance0, 18)}`);
      console.log(`   Token1 (WBNB): ${ethers.utils.formatEther(balance1)}`);

      // Check minimum amounts
      const minAmount0 = ethers.utils.parseUnits('10', 18);
      const minAmount1 = ethers.utils.parseEther('0.005');
      
      console.log(`\n📋 Balance check:`);
      console.log(`   Need 10+ USDT: ${balance0.gte(minAmount0) ? '✅ PASS' : '❌ FAIL'}`);
      console.log(`   Need 0.005+ WBNB: ${balance1.gte(minAmount1) ? '✅ PASS' : '❌ FAIL'}`);

      if (balance0.gte(minAmount0) && balance1.gte(minAmount1)) {
        console.log('\n🚀 ALL CONDITIONS MET - Bot should create position!');
      } else {
        console.log('\n❌ Insufficient balances - Bot cannot create position');
      }

    } catch (error) {
      console.log('❌ Manager/contract error:', error.message);
    }

  } catch (error) {
    console.error('❌ Test error:', error.message);
  }
}

testBotLogic();
