# 🚀 V3 Liquidity Bot with Smart Contract Integration

> Automated PancakeSwap V3 liquidity management with atomic smart contract rebalancing

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.19-blue)](https://soliditylang.org/)
[![BSC](https://img.shields.io/badge/Network-BSC-green)](https://www.bnbchain.org/)

## 🎯 Overview

This project provides a complete automated solution for managing PancakeSwap V3 concentrated liquidity positions. It includes:

- **Smart Contract**: Atomic rebalancing (collect + remove + burn + mint in 1 transaction)
- **Monitoring Bot**: Automatic position tracking and rebalancing
- **Gas Optimization**: 66% savings on rebalancing operations
- **Safety Features**: Atomic execution prevents partial failures

### Key Features

| Feature | Description |
|---------|-------------|
| 🔒 **Atomic Rebalancing** | Collect fees, remove liquidity, burn position, mint new - all in 1 transaction |
| 💰 **Gas Savings** | ~66% cheaper than 5 separate transactions (~$1.20 vs ~$3.50) |
| 🤖 **Auto-Monitoring** | Continuously monitors position range and price |
| 📱 **Telegram Alerts** | Real-time notifications for all operations |
| 🛡️ **Atomic Safety** | All-or-nothing execution prevents stuck states |

## 📋 Project Structure

```
.
├── contracts/
│   ├── V3LiquidityManagerSimple.sol    # Smart contract source
│   ├── deploy-simple.js                # Deployment script
│   └── package.json                    # Contract dependencies
├── smart-rebalance.js                  # Smart contract integration
├── simple_monitor.js                   # Main monitoring bot
├── v3_concentrated_bot.js              # Core bot logic
├── check_positions.js                  # Position status checker
├── use-contract.js                     # Manual contract interface
├── test-contract.js                    # Contract testing
├── .env.example                        # Environment template
├── .gitignore                          # Git ignore rules
└── README.md                           # This file
```

## 🚀 Quick Start

### 1. Prerequisites

- Node.js 16+ 
- BNB for gas fees (~0.02 BNB minimum)
- Wallet with private key
- Telegram bot (optional, for alerts)

### 2. Installation

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/v3-liquidity-bot.git
cd v3-liquidity-bot

# Install dependencies
npm install

# Install contract dependencies (optional)
cd contracts && npm install && cd ..
```

### 3. Configuration

Create `.env` file:

```env
# Network
PROVIDER_URL=https://bsc-dataseed.binance.org

# Wallet
PRIVATE_KEY=your_private_key_here

# Contract (optional - will deploy if not set)
SMART_CONTRACT_ADDRESS=0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f
USE_SMART_CONTRACT=true

# Telegram (optional)
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_chat_id

# Position
POSITION_TOKEN_ID=your_position_token_id
```

⚠️ **Never commit `.env` to GitHub!**

### 4. Deploy Smart Contract (First Time Only)

```bash
# Compile contract
node compile-contract.js

# Deploy to BSC mainnet
node deploy-simple.js
```

### 5. Start Monitoring

```bash
# Windows
start_smart_monitor.bat

# Or manually
node simple_monitor.js
```

## 🎮 Usage

### Manual Operations

```bash
# Check position status
node check_positions.js

# Test smart contract
node test-contract.js

# Manual rebalancing (when OOR)
node smart-rebalance.js 6709689

# Contract operations
node use-contract.js rebalance 6709689 -65000 -64000
node use-contract.js collect 6709689
node use-contract.js exit 6709689
```

### Automated Monitoring

The bot automatically:
1. ✅ Monitors position every 60 seconds
2. 🚨 Detects when position goes out-of-range (OOR)
3. 🚀 Calls smart contract for atomic rebalancing
4. 📱 Sends Telegram alerts
5. 🔄 Tracks new position ID

## 📊 Gas Comparison

| Method | Transactions | Gas Cost | Time | Risk |
|--------|--------------|----------|------|------|
| Old (5 separate) | 5 | ~$3.50 | ~5 blocks | High (partial failures) |
| **Smart Contract** | **1** | **~$1.20** | **~1 block** | **None (atomic)** |

**Annual Savings**: ~$120 (if rebalancing weekly)

## 🔧 Smart Contract

### V3LiquidityManagerSimple

Deployed at: `0xFE380B6d84E58Bd12407ebF70Be4b6c3d4106C1f`

**Functions:**
- `rebalancePosition(tokenId, newTickLower, newTickUpper, minAmount0, minAmount1)` - Main atomic rebalancing
- `emergencyExit(tokenId)` - Collect fees, remove liquidity, burn position
- `collectFees(tokenId)` - Collect accumulated fees

**Benefits:**
- Single atomic transaction
- No partial states
- MEV-resistant
- 66% gas savings

## 🛡️ Security

- **Ownable**: Only owner can execute sensitive functions
- **Atomic Execution**: All operations succeed or all fail
- **Slippage Protection**: minAmount parameters prevent frontrunning
- **Reentrancy Safe**: Follows checks-effects-interactions pattern

## 📱 Telegram Alerts

Set up notifications:

1. Create bot with [@BotFather](https://t.me/botfather)
2. Get chat ID from [@userinfobot](https://t.me/userinfobot)
3. Add to `.env`:
   ```env
   TELEGRAM_BOT_TOKEN=your_token
   TELEGRAM_CHAT_ID=your_chat_id
   ```

## 🔍 Troubleshooting

### Common Issues

**"Not owner" error**
- Ensure your wallet is the contract owner
- Check: `node test-contract.js`

**Gas estimation failed**
- Increase gas limit in scripts
- Ensure sufficient BNB balance

**Position not found**
- Verify token ID is correct
- Check: `node check_positions.js`

**Compilation errors**
- Install solc: `npm install solc@0.8.19`
- Use viaIR: Already enabled in `compile-contract.js`

## 🤝 Contributing

Contributions welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## 📄 License

MIT License - see [LICENSE](LICENSE) file

## 🙏 Acknowledgments

- PancakeSwap V3 for the DEX infrastructure
- OpenZeppelin for security libraries
- Uniswap V3 for the concentrated liquidity model

## ⚠️ Disclaimer

This software is provided as-is. Use at your own risk. Always:
- Test on testnet first
- Start with small amounts
- Monitor your positions regularly
- Keep private keys secure

## 📞 Support

For issues or questions:
- Open a GitHub issue
- Check existing documentation
- Review troubleshooting section

---

**Happy farming! 🚀**
