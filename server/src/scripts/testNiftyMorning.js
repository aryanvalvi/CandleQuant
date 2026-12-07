const mongoose = require('mongoose');
const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function testNifty() {
    await mongoose.connect(process.env.MONGODB_URI);
    await new Promise(r => setTimeout(r, 2000));
    await angelService.ensureAuthenticated();
    const todayStr = '2026-11-16';
    const levels = await marketLevelsService.getLevels('NIFTY', todayStr);
    const candles = await angelService.getCandleData('NIFTY', 'FIVE_MINUTE', todayStr + ' 09:15', todayStr + ' 15:30');
    console.log('NIFTY candles today:', candles?.length);
    if (candles && candles.length > 0) {
        console.log('Earliest:', candles[0].time, 'Latest:', candles[candles.length - 1].time);
        let signals = [];
        for (let i = 2; i < candles.length; i++) {
            const sub = candles.slice(0, i + 1);
            const res = scanAllStrategies({ candles: sub, dailyOHLC: levels.yesterdayOHLC, config: { symbol: 'NIFTY' } });
            if (res && res.activeSignals && res.activeSignals.length > 0) {
                signals.push({ time: candles[i].time.slice(11, 16), sigs: res.activeSignals.map(s => `${s.strategyId} (${s.action})`) });
            }
        }
        console.log('NIFTY Signals today:', signals.length > 0 ? signals : 'NONE');
    }
}
testNifty().catch(console.error);
