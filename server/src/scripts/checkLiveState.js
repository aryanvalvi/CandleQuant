const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const Trade = require('../models/Trade');
const RiskConfig = require('../models/RiskConfig');
const StrategyConfig = require('../models/StrategyConfig');

async function check() {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/candlequant');
    console.log('Connected to MongoDB');

    const trades = await Trade.find().sort({ entryTime: -1 });
    console.log('Total Trades in DB:', trades.length);
    trades.forEach((t, i) => {
        console.log(`Trade #${i+1}: ID=${t.tradeId}, Index=${t.index}, Strategy=${t.strategy}, Type=${t.type}, Status=${t.status}, Date=${t.dateStr}, EntryTime=${t.entryTime}, NetPnL=${t.netPnl}`);
    });

    const riskConfig = await RiskConfig.findOne();
    console.log('\nRiskConfig:', riskConfig ? {
        baseCapital: riskConfig.baseCapital,
        accountEquity: riskConfig.accountEquity,
        maxDailyTrades: riskConfig.maxDailyTrades,
        consecutiveLossStreak: riskConfig.consecutiveLossStreak,
        maxDailyLossStreak: riskConfig.maxDailyLossStreak,
        dailyKillSwitchActive: riskConfig.dailyKillSwitchActive
    } : 'None');

    const stratConfig = await StrategyConfig.findOne();
    console.log('\nStrategyConfig:', stratConfig ? {
        autoTradingEnabled: stratConfig.autoTradingEnabled,
        strategies: stratConfig.strategies,
        indices: stratConfig.indices
    } : 'None');

    process.exit(0);
}
check().catch(console.error);

