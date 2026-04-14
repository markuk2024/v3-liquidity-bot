require('dotenv').config();
const { ethers } = require('ethers');

async function collectFeesFromPosition() {
  console.log('💰 COLLECTING FEES FROM POSITION 6580433\n');
  console.log('=' .repeat(40));

  try {
    const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    const positionManager = new ethers.Contract(
      "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
      [
        "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
        "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)"
      ],
      wallet
    );

    const tokenId = "6580433";

    // Check current position
    const position = await positionManager.positions(tokenId);
    console.log('📊 Current Position Status:');
    console.log(`   Liquidity: ${position.liquidity.toString()}`);
    console.log(`   USDT Owed: ${ethers.utils.formatUnits(position.tokensOwed0, 18)}`);
    console.log(`   WBNB Owed: ${ethers.utils.formatEther(position.tokensOwed1)}`);

    // Check balances before
    const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) external view returns (uint256)"], provider);
    const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) external view returns (uint256)"], provider);
    
    const [balanceBeforeUSDT, balanceBeforeWBNB] = await Promise.all([
      usdtContract.balanceOf(wallet.address),
      wbnbContract.balanceOf(wallet.address)
    ]);

    console.log('\n💰 Balances Before:');
    console.log(`   USDT: ${ethers.utils.formatUnits(balanceBeforeUSDT, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(balanceBeforeWBNB)}`);

    // Collect fees
    console.log('\n🔄 Collecting fees...');
    
    const collectParams = {
      tokenId: tokenId,
      recipient: wallet.address,
      amount0Max: position.tokensOwed0, // Collect exactly what's owed
      amount1Max: position.tokensOwed1  // Collect exactly what's owed
    };

    const tx = await positionManager.collect(collectParams);
    console.log(`✅ Transaction sent: ${tx.hash}`);

    const receipt = await tx.wait();
    console.log(`✅ Transaction confirmed! Gas used: ${receipt.gasUsed.toString()}`);

    // Check balances after
    const [balanceAfterUSDT, balanceAfterWBNB] = await Promise.all([
      usdtContract.balanceOf(wallet.address),
      wbnbContract.balanceOf(wallet.address)
    ]);

    console.log('\n💰 Balances After:');
    console.log(`   USDT: ${ethers.utils.formatUnits(balanceAfterUSDT, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(balanceAfterWBNB)}`);

    // Calculate collected amounts
    const collectedUSDT = balanceAfterUSDT.sub(balanceBeforeUSDT);
    const collectedWBNB = balanceAfterWBNB.sub(balanceBeforeWBNB);

    console.log('\n🎉 Collected Fees:');
    console.log(`   USDT: ${ethers.utils.formatUnits(collectedUSDT, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(collectedWBNB)}`);

    // Check position after collection
    const positionAfter = await positionManager.positions(tokenId);
    console.log('\n📊 Position After Collection:');
    console.log(`   USDT Owed: ${ethers.utils.formatUnits(positionAfter.tokensOwed0, 18)}`);
    console.log(`   WBNB Owed: ${ethers.utils.formatEther(positionAfter.tokensOwed1)}`);

    // Send Telegram alert
    try {
      const https = require('https');
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_CHAT_ID;

      const message = `🤖 *CP MINT - Fees Collected*\n\n` +
        `Token ID: \`${tokenId}\`\n` +
        `USDT Collected: ${ethers.utils.formatUnits(collectedUSDT, 18)}\n` +
        `WBNB Collected: ${ethers.utils.formatEther(collectedWBNB)}\n` +
        `Status: Position now empty (liquidity: 0)`;

      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const data = JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown'
      });

      const options = {
        hostname: 'api.telegram.org',
        port: 443,
        path: `/bot${botToken}/sendMessage`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': data.length
        }
      };

      await new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
          res.on('data', chunk => {});
          res.on('end', resolve);
        });
        req.on('error', reject);
        req.write(data);
        req.end();
      });

      console.log('\n📱 Telegram alert sent!');
    } catch (e) {
      console.log('\n⚠️  Telegram alert failed:', e.message);
    }

  } catch (error) {
    console.error('❌ Error collecting fees:', error.message);
  }
}

collectFeesFromPosition();
