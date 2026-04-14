require('dotenv').config();
const { ethers } = require('ethers');

// Test the exact bot monitor flow
async function testBotMonitorFlow() {
  console.log('🔍 TESTING BOT MONITOR FLOW\n');
  console.log('=' .repeat(50));

  try {
    // Import the monitor like the bot does
    const { SimpleMonitor } = require('./simple_monitor');
    
    console.log('✅ SimpleMonitor imported');
    
    // Create monitor instance
    const monitor = new SimpleMonitor();
    console.log('✅ Monitor instance created');
    
    // Test initialization
    console.log('\n🔧 Testing monitor initialization...');
    
    try {
      await monitor.startMonitoring();
      console.log('✅ Monitor started successfully');
      
      // Let it run for a few seconds to see what it does
      console.log('\n⏳ Letting monitor run for 10 seconds...');
      await new Promise(resolve => setTimeout(resolve, 10000));
      
      console.log('✅ Monitor ran for 10 seconds');
      
    } catch (startError) {
      console.log('❌ Monitor start failed:');
      console.log(`Error: ${startError.message}`);
      
      if (startError.stack) {
        console.log('Stack trace:');
        console.log(startError.stack.split('\n').slice(0, 8).join('\n'));
      }
    }
    
    // Stop the monitor
    try {
      monitor.stop();
      console.log('✅ Monitor stopped');
    } catch (stopError) {
      console.log('⚠️  Monitor stop error:', stopError.message);
    }
    
  } catch (importError) {
    console.log('❌ Import error:', importError.message);
  }
}

testBotMonitorFlow();
