require('dotenv').config();
const { ethers } = require('ethers');

async function checkPositionCreationTimes() {
  console.log('🔍 CHECKING POSITION CREATION TIMES\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
    ],
    provider
  );

  try {
    const positionCount = await positionManager.balanceOf(wallet.address);
    console.log(`Found ${positionCount} positions\n`);

    // Get current block number and timestamp
    const currentBlock = await provider.getBlockNumber();
    const currentBlockData = await provider.getBlock(currentBlock);
    const currentTime = currentBlockData.timestamp * 1000; // Convert to milliseconds

    console.log(`Current block: ${currentBlock}`);
    console.log(`Current time: ${new Date(currentTime).toLocaleString()}\n`);

    for (let i = 0; i < positionCount; i++) {
      try {
        const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
        const position = await positionManager.positions(tokenId);

        console.log(`🎯 Position ${tokenId}:`);
        console.log(`   Token0: ${position.token0}`);
        console.log(`   Token1: ${position.token1}`);
        console.log(`   Fee: ${position.fee} (${position.fee / 10000}%)`);
        console.log(`   Tick Range: ${position.tickLower} to ${position.tickUpper}`);
        console.log(`   Liquidity: ${position.liquidity.toString()}`);
        console.log(`   Tokens Owed: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);

        // Try to estimate creation time by looking at transfer events
        try {
          // Get transfer events for this NFT (mint event)
          const transferFilter = {
            address: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
            topics: [
              ethers.utils.id("Transfer(address,address,uint256)"),
              null, // from (zero address for mint)
              wallet.address.toLowerCase(), // to (your wallet)
              ethers.utils.hexZeroPad(tokenId, 32) // tokenId
            ],
            fromBlock: 0,
            toBlock: currentBlock
          };

          const logs = await provider.getLogs(transferFilter);
          
          if (logs.length > 0) {
            const mintBlock = logs[0].blockNumber;
            const mintBlockData = await provider.getBlock(mintBlock);
            const mintTime = mintBlockData.timestamp * 1000;
            
            const timeAgo = currentTime - mintTime;
            const daysAgo = Math.floor(timeAgo / (1000 * 60 * 60 * 24));
            const hoursAgo = Math.floor((timeAgo % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            
            console.log(`   📅 Created: ${new Date(mintTime).toLocaleString()}`);
            console.log(`   ⏰ Time ago: ${daysAgo} days, ${hoursAgo} hours ago`);
            console.log(`   📦 Mint block: ${mintBlock}`);
          } else {
            console.log(`   📅 Creation time: Could not determine (no mint events found)`);
          }
        } catch (eventError) {
          console.log(`   📅 Creation time: Error checking events - ${eventError.message}`);
        }

        console.log();

      } catch (error) {
        console.log(`❌ Error checking position ${i}:`, error.message);
      }
    }

  } catch (error) {
    console.error('❌ Error checking positions:', error.message);
  }
}

checkPositionCreationTimes();
