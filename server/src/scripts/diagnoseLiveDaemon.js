const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const Trade = require('../models/Trade');
const RiskConfig = require('../models/RiskConfig');
const StrategyConfig = require('../models/StrategyConfig');
const MarketLevels = require('../models/MarketLevels');
const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function diagnose() {
    console.log('=== DIAGNOSING LIVE TRADING DAEMON ===');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✓ Connected to MongoDB Atlas');

    await angelService.ensureAuthenticated();
    console.log('✓ Angel One Authenticated');

    const todayStr = new Date().toISOString().slice(0, 10);
    console.log('Today Date:', todayStr);
    console.log('Local Time:', new Date().toLocaleTimeString('en-IN'));

    // 1. Check Risk Config
    const riskConfig = await RiskConfig.findOne();
    console.log('\n[1] Risk Config:');
    console.log('    Base Capital:', riskConfig?.baseCapital);
    console.log('    Account Equity:', riskConfig?.accountEquity);
    console.log('    Max Daily Trades:', riskConfig?.maxDailyTrades);
    console.log('    Daily Kill Switch Active:', riskConfig?.dailyKillSwitchActive);
    console.log('    Consecutive Losses:', riskConfig?.consecutiveLossStreak);

    // 2. Check Strategy Config
    const stratConfig = await StrategyConfig.getOrCreateDefault();
    console.log('\n[2] Strategy Config:');
    console.log('    Auto Trading Enabled:', stratConfig.autoTradingEnabled);
    console.log('    Active Strategies:', stratConfig.strategies);
    console.log('    Active Indices:', stratConfig.indices);

    // 3. Check Existing Trades
    const allTrades = await Trade.find().sort({ executionTime: -1 });
    console.log(`\n[3] Total Existing Trades in DB: ${allTrades.length}`);
    allTrades.forEach(t => {
        console.log(`    ${t.tradeId} | ${t.index} | ${t.strategy} | Status: ${t.status} | Date: ${t.dateStr} | Net PnL: ₹${t.netPnl}`);
    });

    const openTrade = await Trade.findOne({ status: 'Open (Live)' });
    console.log('    Open Trade currently blocking new trades:', openTrade ? openTrade.tradeId : 'NONE');

    // 4. Test Quotes and Market Levels for NIFTY, BANKNIFTY, FINNIFTY
    const symbols = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'];
    for (const sym of symbols) {
        console.log(`\n[4] Checking ${sym}:`);
        const quote = await angelService.getLiveQuote(sym).catch(e => null);
        console.log(`    Live Spot Quote:`, quote?.spot || 'FAILED');

        const levels = await marketLevelsService.getLevels(sym, todayStr).catch(e => null);
        if (!levels || !levels.yesterdayOHLC) {
            console.log(`    ❌ Market Levels for today: NOT FOUND or yesterdayOHLC missing!`);
        } else {
            console.log(`    ✓ Market Levels found: CPR Pivot=${levels.cpr?.pivot}, TC=${levels.cpr?.tc}, BC=${levels.cpr?.bc}`);
        }

        const candles = await angelService.getCandleData(sym, 'FIVE_MINUTE', `${todayStr} 09:15`, `${todayStr} 15:30`).catch(e => []);
        console.log(`    Intraday 5m Candles retrieved for today: ${candles ? candles.length : 0}`);

        if (candles && candles.length >= 3 && levels && levels.yesterdayOHLC) {
            console.log(`    Evaluating scanAllStrategies for ${sym}...`);
            const scan = scanAllStrategies({
                candles,
                dailyOHLC: levels.yesterdayOHLC,
                config: { symbol: sym }
            });
            console.log(`    Active Signals confirmed right now:`, scan?.activeSignals?.map(s => `${s.strategyId} (${s.action})`) || 'None');
        }
    }

    process.exit(0);
}

diagnose().catch(err => {
    console.error('Diagnostic error:', err);
    process.exit(1);
});

