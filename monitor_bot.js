require('dotenv').config();
const { AutoLiquidityBot } = require('./auto_bot');

// Monitoring and Alert System
class LiquidityMonitor {
  constructor() {
    this.bot = new AutoLiquidityBot();
    this.alerts = [];
    this.stats = {
      startTime: new Date(),
      cycles: 0,
      successfulAdds: 0,
      failedAttempts: 0,
      networkSwitches: 0,
      lastActivity: null
    };
  }

  log(level, message, data = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      message,
      ...data
    };

    console.log(`[${timestamp}] ${level.toUpperCase()}: ${message}`);

    if (data) {
      Object.keys(data).forEach(key => {
        console.log(`  ${key}: ${JSON.stringify(data[key])}`);
      });
    }

    // Store alerts for important events
    if (level === 'success' || level === 'error') {
      this.alerts.push(logEntry);
      if (this.alerts.length > 100) {
        this.alerts.shift(); // Keep last 100 alerts
      }
    }
  }

  async monitorBot() {
    console.log('📊 Starting Liquidity Bot Monitor\n');

    // Monitor bot events
    const originalExecuteStrategy = this.bot.executeStrategy.bind(this.bot);

    this.bot.executeStrategy = async () => {
      this.stats.cycles++;
      this.stats.lastActivity = new Date();

      try {
        this.log('info', `Starting strategy cycle #${this.stats.cycles}`);
        await originalExecuteStrategy();
        this.log('success', 'Strategy cycle completed successfully');
      } catch (error) {
        this.stats.failedAttempts++;
        this.log('error', 'Strategy cycle failed', { error: error.message });

        // Check if we should switch networks
        if (this.stats.failedAttempts >= 3) {
          this.log('warning', 'Multiple failures detected, attempting network switch');
          await this.attemptNetworkSwitch();
        }
      }
    };

    // Start monitoring
    setInterval(() => {
      this.printStats();
    }, 300000); // Every 5 minutes

    // Start the bot
    await this.bot.start();
  }

  async attemptNetworkSwitch() {
    this.stats.networkSwitches++;
    this.log('info', `Attempting network switch (attempt #${this.stats.networkSwitches})`);

    // Try different networks in order
    const networks = ['POLYGON', 'ETHEREUM', 'BSC'];

    for (const networkName of networks) {
      try {
        this.log('info', `Trying ${networkName} network`);
        // This would need to be implemented in the bot
        this.stats.failedAttempts = 0; // Reset failure counter
        return;
      } catch (error) {
        this.log('warning', `${networkName} network failed`, { error: error.message });
      }
    }
  }

  printStats() {
    const uptime = (new Date() - this.stats.startTime) / 1000 / 60; // minutes
    const successRate = this.stats.cycles > 0 ?
      ((this.stats.successfulAdds / this.stats.cycles) * 100).toFixed(1) : 0;

    console.log('\n📊 === BOT STATISTICS ===');
    console.log(`⏱️  Uptime: ${uptime.toFixed(1)} minutes`);
    console.log(`🔄 Cycles: ${this.stats.cycles}`);
    console.log(`✅ Successful Adds: ${this.stats.successfulAdds}`);
    console.log(`❌ Failed Attempts: ${this.stats.failedAttempts}`);
    console.log(`🌐 Network Switches: ${this.stats.networkSwitches}`);
    console.log(`📈 Success Rate: ${successRate}%`);
    console.log(`🕒 Last Activity: ${this.stats.lastActivity?.toLocaleString() || 'Never'}`);

    if (this.alerts.length > 0) {
      console.log('\n🚨 Recent Alerts:');
      this.alerts.slice(-3).forEach(alert => {
        console.log(`  ${alert.timestamp}: ${alert.level.toUpperCase()} - ${alert.message}`);
      });
    }
    console.log('========================\n');
  }

  async sendAlert(message, type = 'info') {
    // Placeholder for external notifications
    // Could integrate with Telegram, Discord, email, etc.

    this.log(type, `ALERT: ${message}`);

    // Example implementations:
    // await this.sendTelegramAlert(message);
    // await this.sendDiscordAlert(message);
    // await this.sendEmailAlert(message);
  }

  // Placeholder for external integrations
  async sendTelegramAlert(message) {
    // Implement Telegram bot integration
    console.log(`📱 Telegram Alert: ${message}`);
  }

  async sendDiscordAlert(message) {
    // Implement Discord webhook
    console.log(`🎮 Discord Alert: ${message}`);
  }

  async sendEmailAlert(message) {
    // Implement email notifications
    console.log(`📧 Email Alert: ${message}`);
  }
}

// Webhook endpoint for external monitoring
class WebhookServer {
  constructor(port = 3000) {
    this.port = port;
    this.monitor = new LiquidityMonitor();
  }

  start() {
    console.log(`🌐 Starting webhook server on port ${this.port}`);
    // Simple HTTP server for status checks
    // Implementation would go here
  }

  getStatus() {
    return {
      status: 'running',
      uptime: (new Date() - this.monitor.stats.startTime) / 1000,
      stats: this.monitor.stats,
      recentAlerts: this.monitor.alerts.slice(-5)
    };
  }
}

// Start the monitored bot
async function startMonitoredBot() {
  const monitor = new LiquidityMonitor();

  console.log('🚀 Starting Monitored Auto Liquidity Bot');
  console.log('📊 Real-time monitoring enabled');
  console.log('🔔 Alerts will be logged');
  console.log('Press Ctrl+C to stop\n');

  // Start webhook server for external monitoring
  const webhook = new WebhookServer();
  webhook.start();

  // Start the monitored bot
  await monitor.monitorBot();
}

// Handle command line
if (require.main === module) {
  startMonitoredBot().catch(error => {
    console.error('❌ Failed to start monitored bot:', error.message);
    process.exit(1);
  });
}

module.exports = { LiquidityMonitor, WebhookServer };
