const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function checkMidday() {
    await mongoose.connect(process.env.MONGODB_URI);
    await angelService.ensureAuthenticated();

    const todayStr = '2026-11-16';
    console.log('=== CHECKING ALL 3 INDICES UP TO 12:45 PM TODAY (2026-11-16) ===\n');

    for (const sym of ['NIFTY', 'BANKNIFTY', 'FINNIFTY']) {
        console.log(`----------------------------------------`);
        console.log(`Checking ${sym}...`);
        
        // Wait 3s between each index
        await new Promise(r => setTimeout(r, 3000));

        const quote = await angelService.getLiveQuote(sym).catch(e => null);
        console.log(`  Live Spot LTP: ${quote?.spot}`);

        const levels = await marketLevelsService.getLevels(sym, todayStr).catch(e => null);
        if (!levels || !levels.yesterdayOHLC) {
            console.log(`  ❌ No market levels found for ${sym}`);
            continue;
        }

        const candles = await angelService.getCandleData(sym, 'FIVE_MINUTE', `${todayStr} 09:15`, `${todayStr} 15:30`).catch(e => []);
        console.log(`  Candles retrieved: ${candles ? candles.length : 0}`);
        if (!candles || candles.length === 0) continue;

        console.log(`  First candle: ${candles[0].time.slice(11, 16)} | Latest candle: ${candles[candles.length - 1].time.slice(11, 16)} (Close: ${candles[candles.length - 1].close})`);

        // Check for any signal between 11:30 AM and 12:45 PM
        let afternoonSignals = 0;
        for (let i = 2; i < candles.length; i++) {
            const sub = candles.slice(0, i + 1);
            const bar = candles[i];
            const timeStr = bar.time.slice(11, 16);
            const res = scanAllStrategies({
                candles: sub,
                dailyOHLC: levels.yesterdayOHLC,
                config: { symbol: sym }
            });
            if (res && res.activeSignals && res.activeSignals.length > 0) {
                console.log(`  [${timeStr}] Signal on ${sym}: ${res.activeSignals.map(s => `${s.strategyId} (${s.action}) | Entry: ${s.entryPrice} | SL: ${s.primaryStopLoss} | Tgt: ${s.target}`).join(', ')}`);
                afternoonSignals++;
            }
        }
        if (afternoonSignals === 0) {
            console.log(`  No strategy signals confirmed on ${sym} today.`);
        }
    }

    process.exit(0);
}

checkMidday().catch(err => {
    console.error('Error:', err);
    process.exit(1);
});

