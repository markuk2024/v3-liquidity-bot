require('dotenv').config();
const { ethers } = require('ethers');

async function checkContractABI() {
  console.log('🔍 CHECKING POSITION MANAGER CONTRACT\n');
  console.log('=' .repeat(45));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    
    const positionManager = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
    
    console.log(`📋 Contract Address: ${positionManager}`);
    
    // Check if contract exists
    const code = await provider.getCode(positionManager);
    console.log(`📦 Contract code exists: ${code !== '0x' ? '✅ YES' : '❌ NO'}`);
    
    if (code === '0x') {
      console.log('❌ WRONG CONTRACT ADDRESS!');
      return;
    }

    // Try to get the actual ABI from BSCScan
    console.log('\n🔍 CHECKING CONTRACT FUNCTIONS...');
    
    // Test common function signatures
    const contract = new ethers.Contract(positionManager, [
      "function createPosition(address token0, address token1, uint256 amount0Desired, uint256 amount1Desired, uint24 fee, tuple(uint256 lowerPercent, uint256 upperPercent) rangeWidth) external payable returns (uint256 tokenId)",
      "function mint(tuple(address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) external payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ], provider);

    console.log('✅ Contract interface created');

    // Test if we can read a position (should work)
    try {
      const position = await contract.positions(1);
      console.log('✅ Can read positions - contract is accessible');
    } catch (error) {
      console.log('❌ Cannot read positions:', error.message);
    }

    // Test the mint function (standard Uniswap V3)
    console.log('\n🔍 TESTING STANDARD MINT FUNCTION...');
    
    try {
      const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
      const contractWithWallet = contract.connect(wallet);
      
      // Standard Uniswap V3 mint parameters
      const mintParams = {
        token0: "0x55d398326f99059fF775485246999027B3197955", // USDT
        token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
        fee: 100, // 0.01%
        tickLower: -65000,
        tickUpper: -64000,
        amount0Desired: ethers.utils.parseUnits('20', 18),
        amount1Desired: ethers.utils.parseEther('0.02'),
        amount0Min: 0,
        amount1Min: 0,
        recipient: wallet.address,
        deadline: Math.floor(Date.now() / 1000) + 300
      };

      const gasEstimate = await contractWithWallet.estimateGas.mint(mintParams);
      console.log(`✅ Mint function works! Gas: ${gasEstimate.toString()}`);
      console.log('🎯 THIS IS THE CORRECT FUNCTION TO USE!');

    } catch (error) {
      console.log('❌ Mint function failed:', error.message);
      
      // Try createPosition function
      console.log('\n🔍 TESTING CREATEPOSITION FUNCTION...');
      
      try {
        const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
        const contractWithWallet = contract.connect(wallet);
        
        const amount0Desired = ethers.utils.parseUnits('20', 18);
        const amount1Desired = ethers.utils.parseEther('0.02');
        const fee = 100;
        const rangeWidth = { lowerPercent: 5, upperPercent: 5 };

        const gasEstimate = await contractWithWallet.estimateGas.createPosition(
          "0x55d398326f99059fF775485246999027B3197955",
          "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
          amount0Desired,
          amount1Desired,
          fee,
          rangeWidth
        );

        console.log(`✅ createPosition works! Gas: ${gasEstimate.toString()}`);

      } catch (error2) {
        console.log('❌ createPosition also failed:', error2.message);
        console.log('🚨 NEITHER FUNCTION WORKS - CUSTOM CONTRACT ISSUE!');
      }
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

checkContractABI();
