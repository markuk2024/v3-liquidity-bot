const solc = require('solc');
const fs = require('fs');
const path = require('path');

console.log('🔨 Compiling V3LiquidityManager.sol...\n');

// Read contract source - use simplified version
const contractPath = path.join(__dirname, 'contracts', 'V3LiquidityManagerSimple.sol');
const source = fs.readFileSync(contractPath, 'utf8');

// Prepare input for compiler
const input = {
  language: 'Solidity',
  sources: {
    'V3LiquidityManager.sol': {
      content: source
    }
  },
  settings: {
    viaIR: true,  // Fix stack too deep error
    optimizer: {
      enabled: true,
      runs: 200
    },
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode']
      }
    }
  }
};

// Find imports and resolve paths
function findImports(importPath) {
  // Map OpenZeppelin and Uniswap imports
  if (importPath.startsWith('@openzeppelin/')) {
    // Use npm package
    try {
      const fullPath = require.resolve(importPath);
      return { contents: fs.readFileSync(fullPath, 'utf8') };
    } catch (e) {
      return { error: 'File not found: ' + importPath };
    }
  }
  if (importPath.startsWith('@uniswap/')) {
    try {
      const fullPath = require.resolve(importPath);
      return { contents: fs.readFileSync(fullPath, 'utf8') };
    } catch (e) {
      return { error: 'File not found: ' + importPath };
    }
  }
  return { error: 'Unknown import: ' + importPath };
}

try {
  // Compile
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
  
  // Check for errors
  if (output.errors) {
    const hasErrors = output.errors.some(e => e.severity === 'error');
    if (hasErrors) {
      console.log('❌ Compilation errors:');
      output.errors.forEach(e => {
        if (e.severity === 'error') {
          console.log('  -', e.formattedMessage);
        }
      });
      process.exit(1);
    }
    
    // Warnings
    output.errors.forEach(e => {
      if (e.severity === 'warning') {
        console.log('⚠️  Warning:', e.message);
      }
    });
  }
  
  // Get contract
  const contract = output.contracts['V3LiquidityManager.sol']['V3LiquidityManagerSimple'];
  
  if (!contract) {
    console.log('❌ Contract not found in output');
    process.exit(1);
  }
  
  // Save bytecode
  const bytecode = contract.evm.bytecode.object;
  fs.writeFileSync('./contracts/V3LiquidityManager.bin', bytecode);
  
  // Save ABI
  const abi = contract.abi;
  fs.writeFileSync('./contracts/V3LiquidityManager.json', JSON.stringify({
    contractName: 'V3LiquidityManager',
    abi: abi,
    bytecode: bytecode
  }, null, 2));
  
  console.log('✅ Compiled successfully!');
  console.log('📄 Bytecode saved to: contracts/V3LiquidityManager.bin');
  console.log('📋 ABI saved to: contracts/V3LiquidityManager.json');
  console.log('\n🚀 Now run: node deploy-simple.js');
  
} catch (error) {
  console.error('❌ Compilation failed:', error.message);
  
  if (error.message.includes('solc')) {
    console.log('\n⚠️  solc not installed. Install with:');
    console.log('npm install solc@0.8.19 --save-dev');
  }
  
  process.exit(1);
}
