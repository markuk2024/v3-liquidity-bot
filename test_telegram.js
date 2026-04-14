require('dotenv').config();

async function testTelegramAlert() {
  console.log('🔍 TESTING TELEGRAM CONNECTION\n');

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  console.log(`Bot Token: ${botToken ? botToken.substring(0, 10) + '...' : 'NOT FOUND'}`);
  console.log(`Chat ID: ${chatId || 'NOT FOUND'}`);

  if (!botToken || !chatId) {
    console.log('❌ Telegram not configured properly');
    return;
  }

  const https = require('https');
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const data = JSON.stringify({
    chat_id: chatId,
    text: `🤖 *CP MINT - Test Message*\n\nTelegram connection is working!\nTime: ${new Date().toLocaleString()}`,
    parse_mode: 'Markdown'
  });

  const options = {
    hostname: 'api.telegram.org',
    port: 443,
    path: `/bot${botToken}/sendMessage`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': data.length
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let responseData = '';
      res.on('data', chunk => responseData += chunk);
      res.on('end', () => {
        try {
          const result = JSON.parse(responseData);
          if (result.ok) {
            console.log('✅ Telegram test successful!');
            console.log('   Message sent to your chat');
          } else {
            console.log('❌ Telegram test failed:', result.description);
          }
        } catch (e) {
          console.log('❌ Error parsing response:', e.message);
        }
        resolve();
      });
    });

    req.on('error', (err) => {
      console.log('❌ Network error:', err.message);
      resolve();
    });

    req.write(data);
    req.end();
  });
}

testTelegramAlert();
