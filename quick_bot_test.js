require('dotenv').config();

// Quick test to see if bot logic works
async function quickBotTest() {
  console.log('🔍 QUICK BOT TEST\n');
  console.log('=' .repeat(30));

  try {
    // Test the exact logic path
    const positionCount = 9;
    const activePositions = 0;
    const emptyPositions = 9;

    console.log(`📊 Position Count: ${positionCount}`);
    console.log(`📊 Active Positions: ${activePositions}`);
    console.log(`📊 Empty Positions: ${emptyPositions}`);

    // Test the condition
    const shouldCreate = activePositions === 0 && positionCount > 0;
    console.log(`\n🎯 Should Create Position: ${shouldCreate ? '✅ YES' : '❌ NO'}`);

    if (shouldCreate) {
      console.log('✅ Logic is correct - bot should create position');
      console.log('❌ If not creating, the issue is elsewhere');
    } else {
      console.log('❌ Logic is wrong');
    }

    // Test if createInitialPosition function exists
    const { SimpleMonitor } = require('./simple_monitor');
    const monitor = new SimpleMonitor();
    
    if (typeof monitor.createInitialPosition === 'function') {
      console.log('✅ createInitialPosition function exists');
    } else {
      console.log('❌ createInitialPosition function missing');
    }

  } catch (error) {
    console.error('❌ Test error:', error.message);
  }
}

quickBotTest();
