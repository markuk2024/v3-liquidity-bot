const { ethers } = require('ethers');
require('dotenv').config();

// Configuration
const CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS || '0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f';
const POSITION_MANAGER_ADDRESS = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
const POOL_ADDRESS = "0x172fcD41E0913e95784454622d1c3724f546f849";

const CONTRACT_ABI = [
  "function rebalancePosition(uint256 tokenId, int24 newTickLower, int24 newTickUpper, uint256 minAmount0, uint256 minAmount1) external returns (uint256 newTokenId)"
];

const POOL_ABI = [
  "function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"
];

const POSITION_MANAGER_ABI = [
  "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
];

async function smartRebalance(tokenId) {
  console.log('🚀 Smart Contract Rebalancing\n');
  console.log('='.repeat(50));
  
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  
  // Get pool current tick
  const pool = new ethers.Contract(POOL_ADDRESS, POOL_ABI, provider);
  const slot0 = await pool.slot0();
  const currentTick = slot0.tick;
  console.log(`📊 Current tick: ${currentTick}`);
  
  // Get position details
  const positionManager = new ethers.Contract(POSITION_MANAGER_ADDRESS, POSITION_MANAGER_ABI, provider);
  const position = await positionManager.positions(tokenId);
  console.log(`📍 Position ${tokenId} range: ${position.tickLower} to ${position.tickUpper}`);
  
  // Check if OOR
  const inRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
  if (inRange) {
    console.log('✅ Position is IN RANGE - no rebalancing needed');
    return { rebalanced: false, reason: 'in_range' };
  }
  
  console.log('🚨 Position is OUT OF RANGE');
  
  // Calculate new range (±1000 ticks from current price)
  const rangeWidth = 1000;
  const newTickLower = currentTick - rangeWidth;
  const newTickUpper = currentTick + rangeWidth;
  
  // Make ticks divisible by tick spacing (for 0.01% fee tier = 1)
  const tickSpacing = 1;
  const adjustedLower = Math.floor(newTickLower / tickSpacing) * tickSpacing;
  const adjustedUpper = Math.floor(newTickUpper / tickSpacing) * tickSpacing;
  
  console.log(`\n🎯 New range: ${adjustedLower} to ${adjustedUpper}`);
  
  // Call smart contract
  console.log('\n🔄 Calling smart contract for atomic rebalancing...');
  const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, wallet);
  
  try {
    const tx = await contract.rebalancePosition(
      tokenId,
      adjustedLower,
      adjustedUpper,
      0,  // minAmount0 - accept any (for now)
      0,  // minAmount1 - accept any (for now)
      {
        gasLimit: 3000000,
        gasPrice: await provider.getGasPrice()
      }
    );
    
    console.log(`⏳ Transaction: ${tx.hash}`);
    const receipt = await tx.wait();
    
    // Parse event for new token ID
    const iface = new ethers.utils.Interface(CONTRACT_ABI);
    const event = receipt.events.find(e => {
      try {
        const parsed = iface.parseLog(e);
        return parsed.name === 'PositionRebalanced';
      } catch {
        return false;
      }
    });
    
    let newTokenId;
    if (event) {
      const parsed = iface.parseLog(event);
      newTokenId = parsed.args.newTokenId.toString();
    }
    
    console.log('\n✅ SUCCESS! Atomic rebalancing complete');
    console.log(`   Old position: ${tokenId}`);
    console.log(`   New position: ${newTokenId || 'unknown'}`);
    console.log(`   Gas used: ${receipt.gasUsed.toString()}`);
    console.log(`   One transaction = collect + remove + burn + mint`);
    
    return {
      rebalanced: true,
      oldTokenId: tokenId,
      newTokenId: newTokenId,
      txHash: tx.hash,
      gasUsed: receipt.gasUsed.toString()
    };
    
  } catch (error) {
    console.error('\n❌ Smart contract rebalancing failed:', error.message);
    if (error.reason) {
      console.error('Reason:', error.reason);
    }
    throw error;
  }
}

// Main execution
const tokenId = process.argv[2] || '6709689';

smartRebalance(tokenId)
  .then(result => {
    console.log('\n' + '='.repeat(50));
    if (result.rebalanced) {
      console.log('🎉 Update your bot to track new position:', result.newTokenId);
    }
    process.exit(0);
  })
  .catch(error => {
    console.error('\n❌ Failed:', error.message);
    process.exit(1);
  });
