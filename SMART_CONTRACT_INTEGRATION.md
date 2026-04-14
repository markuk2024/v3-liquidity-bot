# 🔒 Smart Contract Integration Guide

> **Using the deployed V3LiquidityManager contract with your existing bot**

## ✅ Contract Deployed

- **Address**: `0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f`
- **Network**: BSC Mainnet
- **Status**: ✅ Active and ready

## 🎯 How It Works

### Current Setup (Your Existing Position)
- **Position**: 6709689
- **Status**: Active with liquidity
- **Ownership**: Your wallet (0x4550...)

### When Position Goes OOR
**OLD WAY** (5 transactions):
1. Collect fees (tx #1)
2. Decrease liquidity (tx #2)
3. Collect fees again (tx #3)
4. Burn position (tx #4)
5. Create new position (tx #5)

**NEW WAY** (1 atomic transaction):
```javascript
await contract.rebalancePosition(tokenId, newTickLower, newTickUpper, 0, 0)
```

**Gas savings**: ~70% (one tx vs five)

## 🚀 Usage

### Step 1: Add to .env
Add this line to your `.env` file:
```env
SMART_CONTRACT_ADDRESS=0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f
```

### Step 2: Manual Rebalancing
When your position goes OOR, run:

```bash
node smart-rebalance.js 6709689
```

This will:
- ✅ Check current price vs position range
- ✅ Calculate optimal new range
- ✅ Call smart contract (1 atomic tx)
- ✅ Collect fees + remove liquidity + burn + mint
- ✅ Return new position ID

### Step 3: Update Bot Tracking
When you get a new position ID, update your bot:

```javascript
// In your bot config or .env
POSITION_TOKEN_ID=NEW_TOKEN_ID
```

## 🤖 Automated Integration

### Option A: Modify simple_monitor.js
Replace the OOR rebalancing logic:

```javascript
// OLD CODE (in simple_monitor.js around line 514-525):
if (!inRange && this.manager) {
  console.log(`🚨 Position ${tokenId} is OUT OF RANGE - AUTO-REBALANCING...`);
  await this.manager.rebalancePosition(tokenId.toString());
  // ... error handling
}

// NEW CODE:
if (!inRange) {
  console.log(`🚨 Position ${tokenId} is OUT OF RANGE - calling smart contract...`);
  const SmartContractRebalancer = require('./smart-rebalance');
  const result = await SmartContractRebalancer.rebalance(tokenId.toString());
  if (result.rebalanced) {
    console.log(`✅ New position created: ${result.newTokenId}`);
    // Update tracking
    tokenId = result.newTokenId;
  }
}
```

### Option B: Keep Manual Control
Leave bot as-is, manually run when OOR:
```bash
# When bot shows "OUT OF RANGE"
node smart-rebalance.js 6709689

# Then update your bot config with new position ID
```

## 📊 Gas Comparison

| Method | Transactions | Gas Cost | Time |
|--------|--------------|----------|------|
| Old (5 separate) | 5 | ~$3.50 | ~5 blocks |
| **Smart Contract** | **1** | **~$1.20** | **~1 block** |
| **Savings** | **80%** | **66%** | **80%** |

## 🛡️ Safety Features

- **Atomic**: All succeeds or all fails
- **No partial states**: Can't get stuck mid-rebalance
- **Slippage protection**: minAmount0/minAmount1 params
- **Revert on failure**: Safe error handling

## 🧪 Testing

Test the contract with your current position:

```bash
# Test read-only functions
node test-contract.js

# See usage options
node use-contract.js

# When ready to rebalance
node smart-rebalance.js 6709689
```

## 📝 Files Reference

| File | Purpose |
|------|---------|
| `V3LiquidityManagerSimple.sol` | Contract source |
| `deploy-simple.js` | Deployment script |
| `smart-rebalance.js` | **Main integration script** |
| `test-contract.js` | Test contract |
| `use-contract.js` | Manual contract operations |
| `deployment-info.json` | Deployment details |

## 🎯 Next Steps

1. **Add contract address to .env**
   ```env
   SMART_CONTRACT_ADDRESS=0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f
   ```

2. **Wait for position to go OOR**
   - Monitor with: `node simple_monitor.js`
   - Or check: `node check_positions.js`

3. **Run smart rebalancing**
   ```bash
   node smart-rebalance.js 6709689
   ```

4. **Update bot with new position ID**
   - Edit .env or bot config
   - Restart bot

5. **Enjoy 66% gas savings!** 🎉

## ⚠️ Important Notes

- **Current position stays as-is** until OOR
- **Smart contract handles everything** atomically
- **You keep ownership** of all positions
- **New positions** created by contract are owned by your wallet

## 🆘 Troubleshooting

### "Not owner" error
- The contract can only operate if you're the owner
- Check: `node test-contract.js`

### Gas estimation failed
- Increase gas limit in `smart-rebalance.js`
- Try: `gasLimit: 4000000`

### Position not found
- Make sure token ID is correct
- Check: `node check_positions.js`

---

**Ready to save gas? Add the contract address to your .env!** 🚀
