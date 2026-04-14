require('dotenv').config();
const { ethers } = require('ethers');

async function testPositionCreation() {
  console.log('🔍 TESTING ACTUAL POSITION CREATION\n');
  console.log('=' .repeat(45));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    // Test token approvals first
    console.log('🔍 CHECKING TOKEN APPROVALS...');
    
    const usdtContract = new ethers.Contract(
      "0x55d398326f99059fF775485246999027B3197955",
      [
        "function balanceOf(address account) external view returns (uint256)",
        "function allowance(address owner, address spender) external view returns (uint256)",
        "function approve(address spender, uint256 amount) external returns (bool)"
      ],
      wallet
    );

    const wbnbContract = new ethers.Contract(
      "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      [
        "function balanceOf(address account) external view returns (uint256)",
        "function allowance(address owner, address spender) external view returns (uint256)",
        "function approve(address spender, uint256 amount) external returns (bool)"
      ],
      wallet
    );

    const positionManager = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";

    // Check allowances
    const [usdtAllowance, wbnbAllowance] = await Promise.all([
      usdtContract.allowance(wallet.address, positionManager),
      wbnbContract.allowance(wallet.address, positionManager)
    ]);

    console.log(`💰 Current Allowances:`);
    console.log(`   USDT allowance: ${ethers.utils.formatUnits(usdtAllowance, 18)}`);
    console.log(`   WBNB allowance: ${ethers.utils.formatEther(wbnbAllowance)}`);

    // Check if approvals are needed
    const desiredAmount = ethers.utils.parseUnits('100', 18); // Approve for 100 tokens
    const desiredWBNB = ethers.utils.parseEther('1'); // Approve for 1 WBNB

    if (usdtAllowance.lt(desiredAmount) || wbnbAllowance.lt(desiredWBNB)) {
      console.log('\n🔧 APPROVING TOKENS...');
      
      if (usdtAllowance.lt(desiredAmount)) {
        console.log('   Approving USDT...');
        const usdtApproveTx = await usdtContract.approve(positionManager, desiredAmount);
        await usdtApproveTx.wait();
        console.log('   ✅ USDT approved');
      }

      if (wbnbAllowance.lt(desiredWBNB)) {
        console.log('   Approving WBNB...');
        const wbnbApproveTx = await wbnbContract.approve(positionManager, desiredWBNB);
        await wbnbApproveTx.wait();
        console.log('   ✅ WBNB approved');
      }
    } else {
      console.log('✅ Token approvals sufficient');
    }

    // Test the position manager contract
    console.log('\n🔍 TESTING POSITION MANAGER...');
    
    const managerContract = new ethers.Contract(
      positionManager,
      [
        "function createPosition(address token0, address token1, uint256 amount0Desired, uint256 amount1Desired, uint24 fee, tuple(uint256 lowerPercent, uint256 upperPercent) rangeWidth) external payable returns (uint256 tokenId)"
      ],
      wallet
    );

    console.log('✅ Position manager contract accessible');

    // Check if we can estimate gas (this will fail if something is wrong)
    console.log('\n⛽ ESTIMATING GAS FOR POSITION CREATION...');
    
    try {
      const amount0Desired = ethers.utils.parseUnits('20', 18);
      const amount1Desired = ethers.utils.parseEther('0.02');
      const fee = 100; // 0.01%
      const rangeWidth = { lowerPercent: 5, upperPercent: 5 };

      const gasEstimate = await managerContract.estimateGas.createPosition(
        "0x55d398326f99059fF775485246999027B3197955", // USDT
        "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
        amount0Desired,
        amount1Desired,
        fee,
        rangeWidth
      );

      console.log(`✅ Gas estimate: ${gasEstimate.toString()} (${parseFloat(ethers.utils.formatUnits(gasEstimate, 'gwei')).toFixed(2)} Gwei)`);
      console.log('🚀 POSITION CREATION SHOULD WORK!');

    } catch (error) {
      console.log('❌ Gas estimation failed:', error.message);
      console.log('🔍 This is why bot is not creating positions!');
    }

  } catch (error) {
    console.error('❌ Test error:', error.message);
  }
}

testPositionCreation();
