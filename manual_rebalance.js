require('dotenv').config();
const { ethers } = require('ethers');

// Step-by-step rebalancing for position 5029072
async function manualRebalance() {
  console.log('🔧 MANUAL REBALANCING - Position 5029072\n');

  const provider = new ethers.providers.JsonRpcProvider(process.env.PROVIDER_URL);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

  const positionManagerAddress = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364";
  const positionManager = new ethers.Contract(
    positionManagerAddress,
    [
      "function positions(uint256 tokenId) external view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
      "function decreaseLiquidity((uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) external payable returns (uint256 amount0, uint256 amount1)",
      "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max)) external payable returns (uint256 amount0, uint256 amount1)",
      "function burn(uint256 tokenId) external payable",
      "function mint((address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) external payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)"
    ],
    wallet
  );

  const tokenId = 5029072;
  console.log(`🎯 Rebalancing Position ${tokenId}\n`);

  try {
    // Step 1: Check position details
    console.log('📊 Step 1: Checking position details...');
    const position = await positionManager.positions(tokenId);
    console.log(`   Liquidity: ${position.liquidity.toString()}`);
    console.log(`   Range: ${position.tickLower} to ${position.tickUpper}`);
    console.log(`   Fees owed: ${position.tokensOwed0.toString()} / ${position.tokensOwed1.toString()}\n`);

    // Step 2: Collect fees if any
    console.log('💰 Step 2: Collecting fees...');
    if (position.tokensOwed0.gt(0) || position.tokensOwed1.gt(0)) {
      const collectTx = await positionManager.collect({
        tokenId: tokenId,
        recipient: wallet.address,
        amount0Max: ethers.constants.MaxUint128,
        amount1Max: ethers.constants.MaxUint128
      });
      await collectTx.wait();
      console.log('✅ Fees collected\n');
    } else {
      console.log('ℹ️ No fees to collect\n');
    }

    // Step 3: Decrease liquidity to 0
    console.log('🔄 Step 3: Removing all liquidity...');
    if (position.liquidity.gt(0)) {
      const decreaseTx = await positionManager.decreaseLiquidity({
        tokenId: tokenId,
        liquidity: position.liquidity,
        amount0Min: 0,
        amount1Min: 0,
        deadline: Math.floor(Date.now() / 1000) + 300
      });
      const decreaseReceipt = await decreaseTx.wait();
      console.log('✅ Liquidity removed\n');
    } else {
      console.log('ℹ️ No liquidity to remove\n');
    }

    // Step 4: Collect any remaining fees
    console.log('💰 Step 4: Collecting remaining fees...');
    const collectTx2 = await positionManager.collect({
      tokenId: tokenId,
      recipient: wallet.address,
      amount0Max: ethers.constants.MaxUint128,
      amount1Max: ethers.constants.MaxUint128
    });
    await collectTx2.wait();
    console.log('✅ Remaining fees collected\n');

    // Step 5: Burn the position
    console.log('🔥 Step 5: Burning position...');
    const burnTx = await positionManager.burn(tokenId);
    await burnTx.wait();
    console.log('✅ Position burned\n');

    // Step 6: Check token balances
    console.log('💰 Step 6: Checking available tokens...');
    const token0Contract = new ethers.Contract(position.token0, ["function balanceOf(address) view returns (uint256)"], provider);
    const token1Contract = new ethers.Contract(position.token1, ["function balanceOf(address) view returns (uint256)"], provider);

    const balance0 = await token0Contract.balanceOf(wallet.address);
    const balance1 = await token1Contract.balanceOf(wallet.address);

    console.log(`   USDT: ${ethers.utils.formatUnits(balance0, 18)}`);
    console.log(`   WBNB: ${ethers.utils.formatEther(balance1)}\n`);

    // Step 7: Create new position with shifted range
    if (balance0.gt(0) || balance1.gt(0)) {
      console.log('🏊 Step 7: Creating new position with 2% shift...');

      // Get current price
      const pool = new ethers.Contract(
        "0x36696169C63e42cd08ce11f5deeBbCeBae652050",
        ["function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)"],
        provider
      );
      const slot0 = await pool.slot0();
      const currentPrice = Math.pow(1.0001, slot0[1]);

      // Shift up by 2% since price moved above range
      const shiftedPrice = currentPrice * 1.02;
      console.log(`   Current price: ${currentPrice.toFixed(6)}`);
      console.log(`   Shifted center: ${shiftedPrice.toFixed(6)} (+2%)`);

      // Calculate new range (±5% around shifted price)
      const priceLower = shiftedPrice * 0.95;
      const priceUpper = shiftedPrice * 1.05;

      const tickLower = Math.floor(Math.log(priceLower) / Math.log(1.0001));
      const tickUpper = Math.ceil(Math.log(priceUpper) / Math.log(1.0001));

      console.log(`   New range: ${priceLower.toFixed(6)} - ${priceUpper.toFixed(6)}`);
      console.log(`   New ticks: ${tickLower} - ${tickUpper}`);

      // Create new position
      const mintParams = {
        token0: position.token0,
        token1: position.token1,
        fee: position.fee,
        tickLower: tickLower,
        tickUpper: tickUpper,
        amount0Desired: balance0,
        amount1Desired: balance1,
        amount0Min: 0,
        amount1Min: 0,
        recipient: wallet.address,
        deadline: Math.floor(Date.now() / 1000) + 300
      };

      const mintTx = await positionManager.mint(mintParams);
      const mintReceipt = await mintTx.wait();

      // Extract new token ID from logs
      const transferLog = mintReceipt.logs.find(log =>
        log.topics[0] === ethers.utils.id("Transfer(address,address,uint256)")
      );

      if (transferLog) {
        const newTokenId = ethers.BigNumber.from(transferLog.topics[3]).toString();
        console.log(`🎉 SUCCESS! New position created: ${newTokenId}`);
        console.log(`📊 Range shifted +2% to anticipate continued upward movement`);
      }

    } else {
      console.log('⚠️ No tokens available for new position');
    }

  } catch (error) {
    console.error('❌ Rebalancing failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

manualRebalance();
