require('dotenv').config();
const fs = require('fs');

// Read current .env
const envContent = fs.readFileSync('.env', 'utf8');

// Check if AUTO_MINT_MIN_AMOUNT variables exist
if (!envContent.includes('AUTO_MINT_MIN_AMOUNT0')) {
  console.log('🔧 Adding missing AUTO_MINT_MIN_AMOUNT variables...');
  
  const newContent = envContent + 
    '\n# === AUTO MINT MINIMUM AMOUNTS (for initial position creation) ===\n' +
    'AUTO_MINT_MIN_AMOUNT0=10\n' +
    'AUTO_MINT_MIN_AMOUNT1=0.005\n' +
    'AUTO_MINT_AMOUNT0=20\n' +
    'AUTO_MINT_AMOUNT1=0.02\n';
  
  fs.writeFileSync('.env', newContent);
  console.log('✅ Added missing variables to .env');
} else {
  console.log('✅ AUTO_MINT_MIN_AMOUNT variables already exist');
}

console.log('\n📊 Current relevant .env variables:');
console.log('FRESH_START_MIN_TOKEN0=10');
console.log('FRESH_START_MIN_TOKEN1=0.005');
console.log('AUTO_MINT_MIN_AMOUNT0=10 (added)');
console.log('AUTO_MINT_MIN_AMOUNT1=0.005 (added)');
console.log('AUTO_MINT_AMOUNT0=20 (added)');
console.log('AUTO_MINT_AMOUNT1=0.02 (added)');
