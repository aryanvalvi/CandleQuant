const fs = require('fs');
const path = require('path');
const { scanAllStrategies } = require('../strategies/masterEngine');

async function testTodaySignals() {
    const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/.candles_NIFTY_1year.json'), 'utf-8'));
    const todayCandles = raw.fiveMinCandles.filter(c => c.time.startsWith('2026-11-13'));
    console.log('Today NIFTY 5m candles count:', todayCandles.length);

    // Yesterday's daily candle
    const prevDailyCandle = raw.dailyCandles.find(c => c.time.startsWith('2026-11-12')) || raw.dailyCandles[raw.dailyCandles.length - 2];
    console.log('Yesterday daily candle:', prevDailyCandle.time, 'H:', prevDailyCandle.high, 'L:', prevDailyCandle.low, 'C:', prevDailyCandle.close);

    const dailyOHLC = {
        open: prevDailyCandle.open,
        high: prevDailyCandle.high,
        low: prevDailyCandle.low,
        close: prevDailyCandle.close
    };

    console.log('\n--- SIMULATING TODAY 2026-11-13 BAR-BY-BAR ON NIFTY ---');
    let signalCount = 0;
    for (let i = 2; i < todayCandles.length; i++) {
        const sub = todayCandles.slice(0, i + 1);
        const bar = todayCandles[i];
        const res = scanAllStrategies({
            candles: sub,
            dailyOHLC,
            config: { symbol: 'NIFTY' }
        });
        if (res && res.activeSignals && res.activeSignals.length > 0) {
            signalCount++;
            console.log(`[Bar ${i+1}] Time: ${bar.time.slice(11, 16)} | Close: ${bar.close} | Signals: ${res.activeSignals.map(s => s.strategyId + ' ' + s.action).join(', ')}`);
        }
    }
    console.log(`Total signals triggered today on NIFTY: ${signalCount}`);
}
testTodaySignals().catch(console.error);

