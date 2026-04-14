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

    // Get current block and time
    const currentBlock = await provider.getBlockNumber();
    const currentBlockData = await provider.getBlock(currentBlock);
    const currentTime = currentBlockData.timestamp;

    console.log(`Current block: ${currentBlock}`);
    console.log(`Current time: ${new Date(currentTime * 1000).toLocaleString()}\n`);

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

        // Try to get actual transaction from BSCScan API
        try {
          const apiKey = process.env.BSCSCAN_API_KEY || 'YourApiKey';
          const url = `https://api.bscscan.com/api?module=account&action=tokennfttx&contractaddress=0x46A15B0b27311cedF172AB29E4f4766fbE7F4364&address=${wallet.address}&page=1&offset=100&sort=asc&apikey=${apiKey}`;
          
          const https = require('https');
          const data = await new Promise((resolve, reject) => {
            https.get(url, (res) => {
              let data = '';
              res.on('data', chunk => data += chunk);
              res.on('end', () => resolve(JSON.parse(data)));
            }).on('error', reject);
          });

          if (data.status === '1' && data.result.length > 0) {
            const mintTx = data.result.find(tx => tx.tokenID === tokenId.toString());
            if (mintTx) {
              const mintTime = parseInt(mintTx.timeStamp) * 1000;
              const timeAgo = currentTime * 1000 - mintTime;
              const daysAgo = Math.floor(timeAgo / (1000 * 60 * 60 * 24));
              const hoursAgo = Math.floor((timeAgo % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
              
              console.log(`   📅 Created: ${new Date(mintTime).toLocaleString()}`);
              console.log(`   ⏰ Time ago: ${daysAgo} days, ${hoursAgo} hours ago`);
              console.log(`   📦 Tx hash: ${mintTx.hash}`);
            } else {
              console.log(`   📅 Creation time: Not found in recent transactions`);
            }
          } else {
            console.log(`   📅 Creation time: API error or no transactions found`);
          }
        } catch (apiError) {
          console.log(`   📅 Creation time: API check failed - ${apiError.message}`);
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
