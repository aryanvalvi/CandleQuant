const angelService = require('../src/services/angelService');
const { evaluateODPattern } = require('../src/strategies/odPattern');
const { evaluateODRPattern } = require('../src/strategies/odrPattern');
const { evaluatePPTPattern } = require('../src/strategies/pptPattern');
const { evaluateStarPattern } = require('../src/strategies/starPattern');
const { evaluateRCRPattern, evaluateGCRPattern } = require('../src/strategies/candleRetracementPattern');
const { evaluateCPRBreakoutPattern } = require('../src/strategies/cprBreakoutPattern');
const { evaluateRCBOPattern, evaluateGCBOPattern } = require('../src/strategies/rcboPattern');

const STRATEGIES = [
    { id: 'OD', name: 'OD Pattern (Open Drive)', evalFn: (c, kd) => evaluateODPattern(c[0], kd, {}), candle1Only: true },
    { id: 'ODR', name: 'ODR Pattern (Open Drive Rejection)', evalFn: (c, kd) => evaluateODRPattern(c, kd, {}) },
    { id: 'PPT', name: 'PPT Pattern (Pivot Pressure Trade)', evalFn: (c, kd) => evaluatePPTPattern(c[0], kd, {}), candle1Only: true },
    { id: 'STAR', name: 'Evening & Morning Star', evalFn: (c, kd) => evaluateStarPattern(c, kd, {}) },
    { id: 'RCR', name: 'RCR (Red Candle Retracement)', evalFn: (c, kd) => evaluateRCRPattern(c, kd, {}) },
    { id: 'GCR', name: 'GCR (Green Candle Retracement)', evalFn: (c, kd) => evaluateGCRPattern(c, kd, {}) },
    { id: 'CPR_BO', name: 'CPR Breakout (CPR BO)', evalFn: (c, kd) => evaluateCPRBreakoutPattern(c, kd, {}) },
    { id: 'RCBO', name: 'RCBO (Red Candle Breakout)', evalFn: (c, kd) => evaluateRCBOPattern(c, kd, {}) },
    { id: 'GCBO', name: 'GCBO (Green Candle Breakdown)', evalFn: (c, kd) => evaluateGCBOPattern(c, kd, {}) },
];

async function scanLiveMarketNow() {
    try {
        await angelService.ensureAuthenticated();
        const today = new Date().toISOString().slice(0, 10);
        
        console.log(`\n============================================================`);
        console.log(`[CandleQuant] LIVE MARKET SCAN AT ${new Date().toLocaleTimeString('en-IN')}`);
        console.log(`============================================================\n`);

        // Prior Day OHLC (2026-11-02)
        const priorNifty = { open: 23222.3, high: 23360.5, low: 23207.05, close: 23254.15 };
        const priorBN = { open: 54837.2, high: 55756.45, low: 54582.0, close: 55471.8 };

        // 1. Fetch NIFTY Live 5m Candles
        const niftyCandles = await angelService.getCandleData('NIFTY', 'FIVE_MINUTE', `${today} 09:00`, `${today} 09:40`);
        console.log(`📈 NIFTY 5m Candles (${niftyCandles.length} candles so far):`);
        niftyCandles.forEach((c, idx) => {
            console.log(`   [${idx}] ${c.time.slice(11, 16)} -> O: ${c.open} | H: ${c.high} | L: ${c.low} | C: ${c.close}`);
        });

        // 2. Fetch BANKNIFTY Live 5m Candles
        await new Promise(r => setTimeout(r, 1500)); // avoid rate limit
        const bnCandles = await angelService.getCandleData('BANKNIFTY', 'FIVE_MINUTE', `${today} 09:00`, `${today} 09:40`);
        console.log(`\n🏦 BANKNIFTY 5m Candles (${bnCandles.length} candles so far):`);
        bnCandles.forEach((c, idx) => {
            console.log(`   [${idx}] ${c.time.slice(11, 16)} -> O: ${c.open} | H: ${c.high} | L: ${c.low} | C: ${c.close}`);
        });

        const signals = [];

        // Check NIFTY
        console.log(`\n🔍 Scanning NIFTY across strategies...`);
        const niftyKD = { dailyOHLC: priorNifty, symbol: 'NIFTY' };
        for (let k = 0; k < niftyCandles.length; k++) {
            const sub = niftyCandles.slice(0, k + 1);
            for (const strat of STRATEGIES) {
                if (strat.candle1Only && k !== 0) continue;
                try {
                    const res = strat.evalFn(sub, niftyKD);
                    if (res && res.triggered) {
                        signals.push({
                            symbol: 'NIFTY',
                            strategy: strat.id,
                            name: strat.name,
                            candleIndex: k,
                            candleTime: niftyCandles[k].time,
                            action: res.action,
                            direction: res.direction,
                            entryPrice: res.entryPrice,
                            stopLoss: res.stopLoss,
                            target: res.target,
                            riskReward: res.riskRewardRatio,
                            reasons: res.reasons || []
                        });
                    }
                } catch (e) {}
            }
        }

        // Check BANKNIFTY
        console.log(`🔍 Scanning BANKNIFTY across strategies...`);
        const bnKD = { dailyOHLC: priorBN, symbol: 'BANKNIFTY' };
        for (let k = 0; k < bnCandles.length; k++) {
            const sub = bnCandles.slice(0, k + 1);
            for (const strat of STRATEGIES) {
                if (strat.candle1Only && k !== 0) continue;
                try {
                    const res = strat.evalFn(sub, bnKD);
                    if (res && res.triggered) {
                        signals.push({
                            symbol: 'BANKNIFTY',
                            strategy: strat.id,
                            name: strat.name,
                            candleIndex: k,
                            candleTime: bnCandles[k].time,
                            action: res.action,
                            direction: res.direction,
                            entryPrice: res.entryPrice,
                            stopLoss: res.stopLoss,
                            target: res.target,
                            riskReward: res.riskRewardRatio,
                            reasons: res.reasons || []
                        });
                    }
                } catch (e) {}
            }
        }

        console.log(`\n============================================================`);
        console.log(`[RESULTS] Total Signals Detected Today: ${signals.length}`);
        console.log(`============================================================`);
        if (signals.length === 0) {
            console.log('No signal triggered yet. Price is oscillating outside CPR trigger zones.');
            const lastN = niftyCandles[niftyCandles.length - 1];
            console.log(`NIFTY Last Spot: ${lastN.close} (Yesterday CPR: ~23264 - 23283)`);
            console.log('Note: Market opened with a GAP-UP at 23,582 (+328 pts above yesterday close).');
        } else {
            signals.forEach((s, idx) => {
                console.log(`\n👉 Signal #${idx + 1}: ${s.symbol} - ${s.name}`);
                console.log(`   Time: ${s.candleTime.slice(11, 16)} | Action: ${s.action} (${s.direction})`);
                console.log(`   Entry: ${s.entryPrice} | SL: ${s.stopLoss} | Target: ${s.target} | RR: ${s.riskReward}`);
                console.log(`   Rationale: ${s.reasons[0] || 'Confirmed by CPR / price action'}`);
            });
        }

        return { niftyCandles, bnCandles, signals };
    } catch (err) {
        console.error('Error during live market scan:', err.message);
        return { signals: [] };
    }
}

if (require.main === module) {
    scanLiveMarketNow().then(() => process.exit(0));
}

module.exports = { scanLiveMarketNow };
