const { ethers } = require("ethers");
require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');

// --- Constants ---
const utils = ethers.utils;
const MAX_RETRIES = 5;
const BASE_DELAY = 3000;
const GAS_BUFFER_PERCENT = 20;
const STATE_FILE = path.join(__dirname, '.mint-state.json');
const MIN_ETH_BALANCE = utils.parseEther("0.05");
const TOKEN0_SYMBOL = "ETH";
const TOKEN1_SYMBOL = "USDT";

// [Rest of the code from previous response...]
