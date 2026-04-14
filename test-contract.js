const { ethers } = require('ethers');
require('dotenv').config();

const CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS || '0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f';

const CONTRACT_ABI = [
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)",
  "function emergencyExit(uint256 tokenId) external",
  "function collectFees(uint256 tokenId) external",
  "function transferOwnership(address newOwner) external",
  "function owner() external view returns (address)",
  "function positionManager() external view returns (address)",
  "event PositionRebalanced(uint256 indexed oldTokenId, uint256 indexed newTokenId, address token0, address token1, uint128 liquidityRemoved, uint256 feesCollected0, uint256 feesCollected1)"
];

async function testContract() {
  console.log('🧪 Testing V3LiquidityManager Contract\n');
  console.log('='.repeat(50));
  
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  
  console.log('\n📍 Wallet:', wallet.address);
  console.log('📄 Contract:', CONTRACT_ADDRESS);
  
  const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, wallet);
  
  // Test 1: Check owner
  console.log('\n✅ Test 1: Check owner');
  try {
    const owner = await contract.owner();
    console.log('   Owner:', owner);
    console.log('   Match:', owner === wallet.address ? '✅ YES' : '❌ NO');
  } catch (error) {
    console.log('   ❌ Error:', error.message);
  }
  
  // Test 2: Check position manager
  console.log('\n✅ Test 2: Check position manager');
  try {
    const pm = await contract.positionManager();
    console.log('   Position Manager:', pm);
    console.log('   Expected: 0x46A15B0b27311cedF172AB29E4f4766fbE7F4364');
  } catch (error) {
    console.log('   ❌ Error:', error.message);
  }
  
  // Test 3: Get current position (if any)
  console.log('\n✅ Test 3: Check existing positions');
  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    ["function balanceOf(address owner) external view returns (uint256)",
     "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)"],
    provider
  );
  
  try {
    const balance = await positionManager.balanceOf(wallet.address);
    console.log('   Your positions:', balance.toString());
    
    if (balance.gt(0)) {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, 0);
      console.log('   First position ID:', tokenId.toString());
      console.log('\n💡 To rebalance, run:');
      console.log(`   node use-contract.js rebalance ${tokenId} -65000 -64000`);
    } else {
      console.log('   No positions found. Create one first!');
    }
  } catch (error) {
    console.log('   ❌ Error:', error.message);
  }
  
  console.log('\n' + '='.repeat(50));
  console.log('✅ Contract test complete!');
}

testContract()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  });
