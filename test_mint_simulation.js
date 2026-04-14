require('dotenv').config();
const { ethers } = require('ethers');

async function testMintSimulation() {
  console.log('🔍 TESTING MINT SIMULATION\n');
  console.log('=' .repeat(40));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
    
    const positionContract = new ethers.Contract(
      positionManager,
      [
        "function mint(tuple(address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) external payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
      ],
      wallet
    );

    console.log('🔧 Preparing mint parameters...');

    // Calculate current tick and range like the bot does
    const poolAddress = "0x172fcD41E0913e95784454622d1c3724f546f849";
    const poolContract = new ethers.Contract(
      poolAddress,
      ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
      provider
    );

    const slot0 = await poolContract.slot0();
    const currentTick = slot0.tick;
    
    // Calculate range like the bot
    const tickSpacing = 1; // For 0.01% fee
    const tickLower = Math.floor(currentTick / tickSpacing) * tickSpacing - 200; // 200 ticks below
    const tickUpper = Math.floor(currentTick / tickSpacing) * tickSpacing + 200; // 200 ticks above

    console.log(`📊 Current tick: ${currentTick}`);
    console.log(`🎯 Range: ${tickLower} - ${tickUpper}`);

    const mintParams = {
      token0: "0x55d398326f99059fF775485246999027B3197955", // USDT
      token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
      fee: 100, // 0.01%
      tickLower: tickLower,
      tickUpper: tickUpper,
      amount0Desired: ethers.utils.parseUnits('20', 18),
      amount1Desired: ethers.utils.parseEther('0.02'),
      amount0Min: 0,
      amount1Min: 0,
      recipient: wallet.address,
      deadline: Math.floor(Date.now() / 1000) + 300
    };

    console.log('\n🧪 TESTING STATIC MINT (SIMULATION)...');

    try {
      const result = await positionContract.callStatic.mint(mintParams);
      console.log('✅ Simulation successful!');
      console.log(`   Token ID: ${result.tokenId}`);
      console.log(`   Liquidity: ${result.liquidity}`);
      console.log(`   Amount0: ${ethers.utils.formatUnits(result.amount0, 18)}`);
      console.log(`   Amount1: ${ethers.utils.formatEther(result.amount1)}`);
      
    } catch (simulationError) {
      console.log('❌ Simulation failed!');
      console.log('Error:', simulationError.message);
      
      // Try to extract the revert reason
      if (simulationError.data) {
        console.log('Error data:', simulationError.data);
      }
      
      console.log('\n🔍 This is why the bot fails!');
    }

  } catch (error) {
    console.error('❌ Test error:', error.message);
  }
}

testMintSimulation();
