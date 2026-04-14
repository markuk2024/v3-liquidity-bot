const { ethers } = require('ethers');
require('dotenv').config();

// Contract ABI (only needed functions)
const CONTRACT_ABI = [
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)",
  "function emergencyExit(uint256 tokenId) external",
  "function autoCompound(uint256 tokenId) external",
  "function batchCollectFees(uint256[] calldata tokenIds) external",
  "event PositionRebalanced(uint256 indexed oldTokenId, uint256 indexed newTokenId, address token0, address token1, uint128 liquidityRemoved, uint256 feesCollected0, uint256 feesCollected1)"
];

class SmartContractRebalancer {
  constructor(contractAddress) {
    this.provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    this.wallet = new ethers.Wallet(process.env.PRIVATE_KEY, this.provider);
    this.contract = new ethers.Contract(contractAddress, CONTRACT_ABI, this.wallet);
  }

  /**
   * Atomically rebalance an OOR position using the smart contract
   * One transaction = collect + remove + burn + mint
   */
  async rebalancePosition(tokenId, newTickLower, newTickUpper, minAmount0 = 0, minAmount1 = 0) {
    console.log(`🚀 Calling smart contract to rebalance position ${tokenId}...`);
    
    try {
      // Single atomic transaction
      const tx = await this.contract.rebalancePosition(
        tokenId,
        newTickLower,
        newTickUpper,
        minAmount0,
        minAmount1,
        {
          gasLimit: 1000000, // Conservative estimate
          gasPrice: await this.provider.getGasPrice()
        }
      );
      
      console.log(`⏳ Transaction sent: ${tx.hash}`);
      const receipt = await tx.wait();
      
      // Parse the event to get new token ID
      const event = receipt.events.find(e => e.event === 'PositionRebalanced');
      const newTokenId = event ? event.args.newTokenId.toString() : 'unknown';
      
      console.log(`✅ Rebalance complete!`);
      console.log(`   Old position: ${tokenId}`);
      console.log(`   New position: ${newTokenId}`);
      console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
      console.log(`   Block: ${receipt.blockNumber}`);
      
      return {
        success: true,
        oldTokenId: tokenId,
        newTokenId: newTokenId,
        txHash: tx.hash,
        gasUsed: receipt.gasUsed.toString()
      };
      
    } catch (error) {
      console.error(`❌ Smart contract rebalance failed:`, error.message);
      throw error;
    }
  }

  /**
   * Emergency exit - collect fees, remove liquidity, burn position
   */
  async emergencyExit(tokenId) {
    console.log(`🚨 Emergency exit for position ${tokenId}...`);
    
    try {
      const tx = await this.contract.emergencyExit(tokenId, {
        gasLimit: 500000,
        gasPrice: await this.provider.getGasPrice()
      });
      
      console.log(`⏳ Transaction sent: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`✅ Emergency exit complete!`);
      console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
      
      return {
        success: true,
        txHash: tx.hash,
        gasUsed: receipt.gasUsed.toString()
      };
      
    } catch (error) {
      console.error(`❌ Emergency exit failed:`, error.message);
      throw error;
    }
  }

  /**
   * Auto-compound fees - collect and add back to same position
   */
  async autoCompound(tokenId) {
    console.log(`🔄 Auto-compound for position ${tokenId}...`);
    
    try {
      const tx = await this.contract.autoCompound(tokenId, {
        gasLimit: 500000,
        gasPrice: await this.provider.getGasPrice()
      });
      
      console.log(`⏳ Transaction sent: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`✅ Auto-compound complete!`);
      console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
      
      return {
        success: true,
        txHash: tx.hash,
        gasUsed: receipt.gasUsed.toString()
      };
      
    } catch (error) {
      console.error(`❌ Auto-compound failed:`, error.message);
      throw error;
    }
  }

  /**
   * Batch collect fees from multiple positions (saves gas)
   */
  async batchCollectFees(tokenIds) {
    console.log(`💰 Batch collecting fees from ${tokenIds.length} positions...`);
    
    try {
      const tx = await this.contract.batchCollectFees(tokenIds, {
        gasLimit: 300000 * tokenIds.length,
        gasPrice: await this.provider.getGasPrice()
      });
      
      console.log(`⏳ Transaction sent: ${tx.hash}`);
      const receipt = await tx.wait();
      
      console.log(`✅ Batch collect complete!`);
      console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
      
      return {
        success: true,
        txHash: tx.hash,
        gasUsed: receipt.gasUsed.toString()
      };
      
    } catch (error) {
      console.error(`❌ Batch collect failed:`, error.message);
      throw error;
    }
  }
}

module.exports = SmartContractRebalancer;

// Example usage
if (require.main === module) {
  const CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS || "YOUR_CONTRACT_ADDRESS";
  const rebalancer = new SmartContractRebalancer(CONTRACT_ADDRESS);
  
  // Example: Rebalance position
  const tokenId = "6709689";
  const newTickLower = -65000;
  const newTickUpper = -64000;
  
  rebalancer.rebalancePosition(tokenId, newTickLower, newTickUpper)
    .then(result => {
      console.log("\n🎉 Success:", result);
    })
    .catch(error => {
      console.error("\n❌ Failed:", error.message);
    });
}
