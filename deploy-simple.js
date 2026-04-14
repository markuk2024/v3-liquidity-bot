const { ethers } = require('ethers');
require('dotenv').config();
const fs = require('fs');

// BSC Mainnet addresses
const POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const SWAP_ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";

// Contract ABI - only the functions we need for deployment
const CONTRACT_ABI = [
  "constructor(address _positionManager)",
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)",
  "function emergencyExit(uint256 tokenId) external",
  "function collectFees(uint256 tokenId) external",
  "function transferOwnership(address newOwner) external",
  "function owner() external view returns (address)",
  "function positionManager() external view returns (address)"
];

async function deployContract() {
  console.log('🚀 Deploying V3LiquidityManager...\n');
  
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  
  console.log('📍 Deploying with account:', wallet.address);
  const balance = await wallet.getBalance();
  console.log('💰 Balance:', ethers.utils.formatEther(balance), 'BNB');
  
  if (balance.lt(ethers.utils.parseEther("0.01"))) {
    console.log('❌ Insufficient balance. Need at least 0.01 BNB for gas.');
    return;
  }
  
  // Read compiled bytecode from file
  // You need to compile the contract first using an online compiler
  const bytecodePath = './contracts/V3LiquidityManager.bin';
  
  if (!fs.existsSync(bytecodePath)) {
    console.log('\n⚠️  BYTECODE NOT FOUND!');
    console.log('\nTo deploy, you need to compile the contract first.');
    console.log('\n📝 Quick compile using Remix IDE:');
    console.log('1. Go to https://remix.ethereum.org');
    console.log('2. Create new file: V3LiquidityManager.sol');
    console.log('3. Copy contents from: contracts/V3LiquidityManager.sol');
    console.log('4. Compile with Solidity 0.8.19');
    console.log('5. Copy bytecode to: contracts/V3LiquidityManager.bin');
    console.log('\nOr use this alternative:');
    console.log('- Stop other bots briefly');
    console.log('- Run: cd contracts-fresh && npm install --legacy-peer-deps');
    console.log('- Then: npx hardhat compile');
    return;
  }
  
  const bytecode = fs.readFileSync(bytecodePath, 'utf8').trim();
  
  // Create factory and deploy
  const factory = new ethers.ContractFactory(CONTRACT_ABI, bytecode, wallet);
  
  console.log('\n⏳ Deploying contract...');
  const contract = await factory.deploy(POSITION_MANAGER, {
    gasLimit: 3000000,
    gasPrice: await provider.getGasPrice()
  });
  
  console.log('⏳ Waiting for confirmation...');
  await contract.deployed();
  
  console.log('\n✅ SUCCESS! Contract deployed!');
  console.log('📄 Address:', contract.address);
  console.log('📝 TX Hash:', contract.deployTransaction.hash);
  console.log('⛽ Gas used:', contract.deployTransaction.gasLimit.toString());
  
  // Save deployment info
  const deploymentInfo = {
    network: "bsc",
    contractAddress: contract.address,
    positionManager: POSITION_MANAGER,
    deployer: wallet.address,
    transactionHash: contract.deployTransaction.hash,
    timestamp: new Date().toISOString()
  };
  
  fs.writeFileSync('deployment-info.json', JSON.stringify(deploymentInfo, null, 2));
  console.log('\n💾 Saved to deployment-info.json');
  
  console.log('\n🎯 Next steps:');
  console.log('1. Update .env: SMART_CONTRACT_ADDRESS=' + contract.address);
  console.log('2. Test with: node test-contract.js');
}

deployContract()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('\n❌ Deployment failed:', error.message);
    process.exit(1);
  });
