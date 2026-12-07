const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function testNow() {
    await mongoose.connect(process.env.MONGODB_URI);
    await angelService.ensureAuthenticated();
    const now = new Date();
    const todayStr = '2026-11-16';
    const currentHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

    for (const sym of ['NIFTY', 'BANKNIFTY', 'FINNIFTY']) {
        await new Promise(r => setTimeout(r, 2000));
        const levels = await marketLevelsService.getLevels(sym, todayStr);
        const candles = await angelService.getCandleData(sym, 'FIVE_MINUTE', todayStr + ' 09:15', todayStr + ' ' + currentHM);
        console.log(`\n=== ${sym} ===`);
        console.log(`Candles retrieved: ${candles ? candles.length : 0}`);
        if (candles && candles.length > 0) {
            console.log(`Latest candle: ${candles[candles.length - 1].time} | Close: ${candles[candles.length - 1].close}`);
            const res = scanAllStrategies({ candles, dailyOHLC: levels.yesterdayOHLC, config: { symbol: sym } });
            console.log(`Active Signals right now:`, res?.activeSignals?.map(s => `${s.strategyId} (${s.action}) | Entry: ${s.entryPrice} | SL: ${s.primaryStopLoss} | Tgt: ${s.target}`) || 'None');
        }
    }
    process.exit(0);
}
testNow().catch(console.error);

