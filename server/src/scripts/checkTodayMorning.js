const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function testThisMorning() {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✓ Connected to MongoDB Atlas');

    await angelService.ensureAuthenticated();
    console.log('✓ Angel One Authenticated');

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    console.log('Testing live data for today:', todayStr);
    console.log('Current machine time:', now.toLocaleTimeString('en-IN'));

    for (const sym of ['NIFTY', 'BANKNIFTY', 'FINNIFTY']) {
        console.log(`\n========================================`);
        console.log(`Checking ${sym}...`);
        console.log(`========================================`);

        const quote = await angelService.getLiveQuote(sym).catch(e => null);
        console.log('Live Spot:', quote?.spot);

        const levels = await marketLevelsService.getLevels(sym, todayStr).catch(e => null);
        console.log('CPR Pivot:', levels?.cpr?.pivot, 'TC:', levels?.cpr?.tc, 'BC:', levels?.cpr?.bc);

        const fromTime = `${todayStr} 09:15`;
        const toTime = `${todayStr} 15:30`;
        const candles = await angelService.getCandleData(sym, 'FIVE_MINUTE', fromTime, toTime).catch(e => []);
        console.log(`Today 5m candles so far: ${candles ? candles.length : 0}`);

        if (candles && candles.length > 0) {
            console.log(`First candle: ${candles[0].time} | Latest: ${candles[candles.length - 1].time}`);

            let signalsFound = 0;
            for (let i = 2; i < candles.length; i++) {
                const sub = candles.slice(0, i + 1);
                const bar = candles[i];
                const res = scanAllStrategies({
                    candles: sub,
                    dailyOHLC: levels.yesterdayOHLC,
                    config: { symbol: sym }
                });
                if (res && res.activeSignals && res.activeSignals.length > 0) {
                    signalsFound++;
                    console.log(`  [${bar.time.slice(11, 16)}] Signals on ${sym}: ${res.activeSignals.map(s => `${s.strategyId} (${s.action})`).join(', ')}`);
                }
            }
            if (signalsFound === 0) {
                console.log(`  No strategy signals triggered yet on ${sym} this morning.`);
            }
        }
    }
    process.exit(0);
}

testThisMorning().catch(err => {
    console.error('Error:', err);
    process.exit(1);
});

