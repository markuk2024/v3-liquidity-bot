require('dotenv').config();
const { ethers } = require('ethers');

// Collect fees from positions with value without removing them
async function collectFeesOnly() {
  console.log('💰 COLLECTING FEES FROM VALUABLE POSITIONS\n');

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

  // Positions with fees to collect
  const positionsWithFees = ["5031327", "6451159", "6187271"];

  let totalUSDT = ethers.BigNumber.from(0);
  let totalWBNB = ethers.BigNumber.from(0);

  for (const tokenIdStr of positionsWithFees) {
    try {
      const tokenId = ethers.BigNumber.from(tokenIdStr);
      console.log(`💰 Collecting fees from position ${tokenId}...`);

      // Check current fees
      const position = await positionManager.positions(tokenId);
      console.log(`   Current fees: ${ethers.utils.formatUnits(position.tokensOwed0, 18)} USDT, ${ethers.utils.formatEther(position.tokensOwed1)} WBNB`);

      // Collect fees
      const collectParams = {
        tokenId: tokenId,
        recipient: wallet.address,
        amount0Max: ethers.constants.MaxUint128,
        amount1Max: ethers.constants.MaxUint128
      };

      const collectTx = await positionManager.collect(collectParams);
      const receipt = await collectTx.wait();
      
      console.log(`   ✅ Collected! Tx: ${receipt.transactionHash}`);

      // Add to totals (use the values we checked before collecting)
      if (position.tokensOwed0.gt(0)) totalUSDT = totalUSDT.add(position.tokensOwed0);
      if (position.tokensOwed1.gt(0)) totalWBNB = totalWBNB.add(position.tokensOwed1);

    } catch (error) {
      console.log(`   ❌ Error collecting from ${tokenIdStr}:`, error.message);
    }
  }

  console.log('\n' + '=' .repeat(60));
  console.log('💰 FEES COLLECTED SUMMARY:');
  console.log(`   USDT collected: ${ethers.utils.formatUnits(totalUSDT, 18)}`);
  console.log(`   WBNB collected: ${ethers.utils.formatEther(totalWBNB)}`);
  
  // Estimate USD value
  const wbnbValue = parseFloat(ethers.utils.formatEther(totalWBNB)) * 600;
  const totalValue = parseFloat(ethers.utils.formatUnits(totalUSDT, 18)) + wbnbValue;
  console.log(`   Estimated value: $${totalValue.toFixed(2)}`);
  console.log('✅ Fees are now in your wallet!');
}

collectFeesOnly();
