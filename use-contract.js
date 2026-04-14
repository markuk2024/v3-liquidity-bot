const { ethers } = require('ethers');
require('dotenv').config();

const CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS || '0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f';

const CONTRACT_ABI = [
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)",
  "function emergencyExit(uint256 tokenId) external",
  "function collectFees(uint256 tokenId) external",
  "function owner() external view returns (address)"
];

const POSITION_MANAGER_ABI = [
  "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
];

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  
  if (!command) {
    console.log('🤖 V3LiquidityManager Contract Interface\n');
    console.log('Usage: node use-contract.js <command> [args]\n');
    console.log('Commands:');
    console.log('  rebalance <tokenId> <tickLower> <tickUpper>  - Rebalance OOR position');
    console.log('  collect <tokenId>                             - Collect fees');
    console.log('  exit <tokenId>                                - Emergency exit\n');
    console.log('Examples:');
    console.log('  node use-contract.js rebalance 6709689 -65000 -64000');
    console.log('  node use-contract.js collect 6709689');
    console.log('  node use-contract.js exit 6709689');
    return;
  }
  
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, wallet);
  
  console.log(`🚀 Executing: ${command}\n`);
  
  try {
    switch (command) {
      case 'rebalance': {
        const tokenId = args[1];
        const tickLower = parseInt(args[2]);
        const tickUpper = parseInt(args[3]);
        
        if (!tokenId || isNaN(tickLower) || isNaN(tickUpper)) {
          console.log('❌ Usage: node use-contract.js rebalance <tokenId> <tickLower> <tickUpper>');
          return;
        }
        
        console.log(`🔄 Rebalancing position ${tokenId}...`);
        console.log(`   New range: ${tickLower} to ${tickUpper}`);
        
        const tx = await contract.rebalancePosition(tokenId, tickLower, tickUpper, 0, 0, {
          gasLimit: 3000000,
          gasPrice: await provider.getGasPrice()
        });
        
        console.log(`⏳ Transaction: ${tx.hash}`);
        const receipt = await tx.wait();
        
        // Parse event for new token ID
        const event = receipt.events.find(e => e.event === 'PositionRebalanced');
        if (event) {
          console.log(`\n✅ SUCCESS!`);
          console.log(`   Old position: ${event.args.oldTokenId.toString()}`);
          console.log(`   New position: ${event.args.newTokenId.toString()}`);
          console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
        }
        break;
      }
      
      case 'collect': {
        const tokenId = args[1];
        if (!tokenId) {
          console.log('❌ Usage: node use-contract.js collect <tokenId>');
          return;
        }
        
        console.log(`💰 Collecting fees from position ${tokenId}...`);
        
        const tx = await contract.collectFees(tokenId, {
          gasLimit: 500000,
          gasPrice: await provider.getGasPrice()
        });
        
        console.log(`⏳ Transaction: ${tx.hash}`);
        const receipt = await tx.wait();
        
        console.log(`\n✅ Fees collected!`);
        console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
        break;
      }
      
      case 'exit': {
        const tokenId = args[1];
        if (!tokenId) {
          console.log('❌ Usage: node use-contract.js exit <tokenId>');
          return;
        }
        
        console.log(`🚨 Emergency exit for position ${tokenId}...`);
        
        const tx = await contract.emergencyExit(tokenId, {
          gasLimit: 1000000,
          gasPrice: await provider.getGasPrice()
        });
        
        console.log(`⏳ Transaction: ${tx.hash}`);
        const receipt = await tx.wait();
        
        console.log(`\n✅ Emergency exit complete!`);
        console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
        break;
      }
      
      default:
        console.log(`❌ Unknown command: ${command}`);
        console.log('Run without arguments to see usage.');
    }
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    if (error.reason) {
      console.error('Reason:', error.reason);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('❌ Failed:', error);
    process.exit(1);
  });
