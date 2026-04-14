require('dotenv').config();
const { ethers } = require('ethers');

// Dedicated rebalancing script for out-of-range positions
async function rebalanceOutOfRangePositions() {
  console.log('🔄 REBALANCING OUT-OF-RANGE V3 POSITIONS\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  // Import V3 manager
  const { V3LiquidityManager } = require('./v3_concentrated_bot');
  const manager = new V3LiquidityManager('BSC');
  await manager.initialize();

  console.log(`👤 Wallet: ${wallet.address}\n`);

  try {
    // Check ETH balance for gas
    const ethBalance = await provider.getBalance(wallet.address);
    const ethAmount = parseFloat(ethers.utils.formatEther(ethBalance));

    console.log(`⛽ ETH Balance: ${ethAmount.toFixed(6)}`);
    console.log(`💡 Need ~0.001 ETH for rebalancing\n`);

    if (ethAmount < 0.0005) {
      console.log('❌ INSUFFICIENT GAS - Need at least 0.0005 ETH');
      console.log('💡 Add gas to wallet or rebalance manually via PancakeSwap V3');
      return;
    }

    // Get user's positions
    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function balanceOf(address owner) external view returns (uint256)",
        "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)"
      ],
      provider
    );

    const balance = await positionManager.balanceOf(wallet.address);
    const positionCount = balance.toNumber();

    console.log(`🎯 Checking ${positionCount} positions for rebalancing...\n`);

    let rebalanced = 0;

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        console.log(`🔍 Checking Position ${tokenId.toString()}...`);

        // Check if out of range
        const status = await manager.checkPositionStatus(tokenId);

        if (status.inRange) {
          console.log(`   ✅ IN RANGE - Skipping\n`);
          continue;
        }

        console.log(`   ❌ OUT OF RANGE - Rebalancing with 2% shift...`);

        // Rebalance with 2% shift
        await manager.rebalancePosition(tokenId);
        rebalanced++;

        console.log(`   🎯 Position ${tokenId.toString()} rebalanced!\n`);

        // Small delay between rebalances
        await new Promise(resolve => setTimeout(resolve, 2000));

      } catch (error) {
        console.error(`   ❌ Error rebalancing position ${i}:`, error.message);
      }
    }

    if (rebalanced > 0) {
      console.log(`🎉 SUCCESS: Rebalanced ${rebalanced} positions!`);
      console.log('📊 ±5% ranges shifted by 2% to anticipate price movement');
    } else {
      console.log('✅ All positions are currently in range');
    }

    console.log('\n📊 Run: node monitor_my_positions.js (to verify)');

  } catch (error) {
    console.error('❌ Rebalancing error:', error.message);
  }
}

rebalanceOutOfRangePositions();
