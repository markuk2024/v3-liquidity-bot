require('dotenv').config();

// Test the exact bot position check
async function testPositionCheck() {
  console.log('🔍 TESTING POSITION CHECK\n');
  console.log('=' .repeat(40));

  try {
    // Load the monitor
    const { SimpleMonitor } = require('./simple_monitor');
    const monitor = new SimpleMonitor();

    console.log('✅ Monitor loaded');

    // Test the position check directly
    console.log('\n🔍 Testing checkAllPositions...');
    
    const result = await monitor.checkAllPositions();
    
    console.log(`\n✅ Position check completed`);
    console.log(`🎯 Result: ${result}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.stack) {
      console.log('Stack:', error.stack.split('\n').slice(0, 5).join('\n'));
    }
  }
}

testPositionCheck();
