require('dotenv').config();

// Continuous emergency monitor - runs forever
async function continuousEmergencyMonitor() {
  console.log('🚨 CONTINUOUS EMERGENCY MONITOR STARTED\n');
  console.log('=' .repeat(50));
  console.log('⚡ 1-minute intervals with OOR protection');
  console.log('💰 Immediate fee collection on OOR');
  console.log('🛡️ Loss prevention enabled');
  console.log('=' .repeat(50));

  while (true) {
    try {
      console.log(`\n⏰ ${new Date().toLocaleString()} - Running emergency check...`);
      
      await runEmergencyCheck();
      
      console.log('✅ Check completed, waiting 60 seconds...');
      await new Promise(resolve => setTimeout(resolve, 60000));
      
    } catch (error) {
      console.error('❌ Monitor error:', error.message);
      console.log('⏳ Waiting 60 seconds before retry...');
      await new Promise(resolve => setTimeout(resolve, 60000));
    }
  }
}

async function runEmergencyCheck() {
  const { ethers } = require('ethers');
  
  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManager = new ethers.Contract(
    "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
    [
      "function balanceOf(address owner) external view returns (uint256)",
      "function tokenOfOwnerByIndex(address owner, uint256 index) external view returns (uint256)",
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
      "function collect(tuple(uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) external payable returns (uint256 amount0, uint256 amount1)",
      "function decreaseLiquidity(tuple(uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) external payable returns (uint256 amount0, uint256 amount1)",
      "function mint(tuple(address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) external payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
    ],
    wallet
  );

  // Get current tick
  const poolContract = new ethers.Contract(
    "0x172fcD41E0913e95784454622d1c3724f546f849",
    ["function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"],
    provider
  );

  const slot0 = await poolContract.slot0();
  const currentTick = slot0.tick;

  const balance = await positionManager.balanceOf(wallet.address);
  const positionCount = balance.toNumber();

  let activePositions = 0;
  let emptyPositions = 0;
  let oorPositions = 0;
  let feesCollected = { usdt: 0, wbnb: 0 };

  // Check all positions
  for (let i = 0; i < positionCount; i++) {
    try {
      const tokenId = await positionManager.tokenOfOwnerByIndex(wallet.address, i);
      const position = await positionManager.positions(tokenId);

      const isInRange = currentTick >= position.tickLower && currentTick <= position.tickUpper;
      
      if (position.liquidity.eq(0)) {
        emptyPositions++;
      } else {
        activePositions++;
        
        if (!isInRange) {
          oorPositions++;
          console.log(`🚨 Position ${tokenId.toString().slice(-6)} OOR - Emergency action!`);
          
          // Collect fees immediately
          if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
            try {
              const collectParams = {
                tokenId: tokenId,
                recipient: wallet.address,
                amount0Max: position.tokensOwed0,
                amount1Max: position.tokensOwed1
              };

              const tx = await positionManager.collect(collectParams);
              console.log(`   💰 Fees collected: ${tx.hash}`);
              await tx.wait();
              
              feesCollected.usdt += parseFloat(ethers.utils.formatUnits(position.tokensOwed0, 18));
              feesCollected.wbnb += parseFloat(ethers.utils.formatEther(position.tokensOwed1));
              
            } catch (collectError) {
              console.log(`   ❌ Fee collection failed: ${collectError.message}`);
            }
          }

          // Remove liquidity to prevent further losses
          try {
            const decreaseParams = {
              tokenId: tokenId,
              liquidity: position.liquidity,
              amount0Min: 0,
              amount1Min: 0,
              deadline: Math.floor(Date.now() / 1000) + 300
            };

            const tx = await positionManager.decreaseLiquidity(decreaseParams);
            console.log(`   🛡️ Liquidity removed: ${tx.hash}`);
            await tx.wait();

            // Collect remaining tokens
            const collectParams = {
              tokenId: tokenId,
              recipient: wallet.address,
              amount0Max: ethers.constants.MaxUint256,
              amount1Max: ethers.constants.MaxUint256
            };

            const collectTx = await positionManager.collect(collectParams);
            console.log(`   ✅ Tokens collected: ${collectTx.hash}`);
            await collectTx.wait();

          } catch (decreaseError) {
            console.log(`   ❌ Liquidity removal failed: ${decreaseError.message}`);
          }
        }
      }

    } catch (error) {
      console.log(`❌ Error checking position ${i}: ${error.message}`);
    }
  }

  // Summary
  console.log(`📊 Status: ${activePositions} active, ${emptyPositions} empty, ${oorPositions} OOR`);
  
  if (feesCollected.usdt > 0 || feesCollected.wbnb > 0) {
    console.log(`💰 Emergency collection: ${feesCollected.usdt} USDT, ${feesCollected.wbnb} WBNB`);
  }

  // Create new position if all are empty
  if (activePositions === 0 && emptyPositions > 0) {
    console.log(`🔄 All positions empty - Creating new position...`);
    
    try {
      const usdtContract = new ethers.Contract("0x55d398326f99059fF775485246999027B3197955", ["function balanceOf(address) external view returns (uint256)"], provider);
      const wbnbContract = new ethers.Contract("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", ["function balanceOf(address) external view returns (uint256)"], provider);
      
      const [usdtBalance, wbnbBalance] = await Promise.all([
        usdtContract.balanceOf(wallet.address),
        wbnbContract.balanceOf(wallet.address)
      ]);

      if (usdtBalance.gte(ethers.utils.parseUnits('7', 18)) && wbnbBalance.gte(ethers.utils.parseEther('0.015'))) {
        const tickSpacing = 1;
        const tickLower = Math.floor(currentTick / tickSpacing) * tickSpacing - 200;
        const tickUpper = Math.floor(currentTick / tickSpacing) * tickSpacing + 200;

        const mintParams = {
          token0: "0x55d398326f99059fF775485246999027B3197955",
          token1: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
          fee: 100,
          tickLower: tickLower,
          tickUpper: tickUpper,
          amount0Desired: ethers.utils.parseUnits('7', 18),
          amount1Desired: ethers.utils.parseEther('0.015'),
          amount0Min: 0,
          amount1Min: 0,
          recipient: wallet.address,
          deadline: Math.floor(Date.now() / 1000) + 300
        };

        const tx = await positionManager.mint(mintParams);
        console.log(`🎉 New position: ${tx.hash}`);
        await tx.wait();
        
        // Send Telegram alert
        try {
          const https = require('https');
          const botToken = process.env.TELEGRAM_BOT_TOKEN;
          const chatId = process.env.TELEGRAM_CHAT_ID;

          const message = `🤖 *Emergency Monitor - Position Created*\n\n` +
            `Token ID: Pending confirmation\n` +
            `Amount: 7 USDT + 0.015 WBNB\n` +
            `Range: ${tickLower} to ${tickUpper}\n` +
            `Status: Active with OOR protection`;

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

          console.log('📱 Telegram alert sent');
        } catch (e) {
          console.log('⚠️ Telegram alert failed');
        }

      } else {
        console.log(`❌ Insufficient balance for new position`);
      }
    } catch (createError) {
      console.log(`❌ Position creation failed: ${createError.message}`);
    }
  }
}

// Start the continuous monitor
continuousEmergencyMonitor().catch(error => {
  console.error('❌ Monitor failed to start:', error);
  process.exit(1);
});
