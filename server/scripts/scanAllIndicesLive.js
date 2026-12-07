const angelService = require('../src/services/angelService');
const { evaluateCPRBreakoutPattern } = require('../src/strategies/cprBreakoutPattern');
const { evaluateRCBOPattern } = require('../src/strategies/rcboPattern');
const { evaluateStarPattern } = require('../src/strategies/starPattern');
const { evaluateGCRPattern } = require('../src/strategies/candleRetracementPattern');

async function scanAllIndices() {
    try {
        await angelService.ensureAuthenticated();
        const today = new Date().toISOString().slice(0, 10);
        
        console.log(`\n======================================================================`);
        console.log(`  CANDLEQUANT MULTI-INDEX SCANNER (NIFTY | BANKNIFTY | FINNIFTY)     `);
        console.log(`  Time: ${new Date().toLocaleTimeString('en-IN')}`);
        console.log(`======================================================================\n`);

        const indices = [
            {
                symbol: 'NIFTY',
                prior: { open: 23222.3, high: 23360.5, low: 23207.05, close: 23254.15 },
                lotSize: 25,
                atmStep: 50,
            },
            {
                symbol: 'BANKNIFTY',
                prior: { open: 54837.2, high: 55756.45, low: 54582.0, close: 55471.8 },
                lotSize: 15,
                atmStep: 100,
            },
            {
                symbol: 'FINNIFTY',
                prior: { open: 24700.0, high: 24950.0, low: 24650.0, close: 24899.05 },
                lotSize: 25,
                atmStep: 50,
            }
        ];

        const detectedSignals = [];

        for (const idx of indices) {
            console.log(`📡 Fetching live 5m candles for ${idx.symbol}...`);
            let candles = [];
            try {
                candles = await angelService.getCandleData(idx.symbol, 'FIVE_MINUTE', `${today} 09:15`, `${today} 11:40`);
            } catch (err) {
                console.log(`   Rate limit / API error on ${idx.symbol}: ${err.message}`);
            }

            if (!candles || candles.length === 0) {
                console.log(`   (No candles returned for ${idx.symbol})`);
                await new Promise(r => setTimeout(r, 1600));
                continue;
            }

            const lastC = candles[candles.length - 1];
            console.log(`   ✅ ${idx.symbol}: ${candles.length} candles | Last [${lastC.time.slice(11, 16)}] Spot: ${lastC.close}`);

            const kd = { dailyOHLC: idx.prior, symbol: idx.symbol };

            // Check Strategies on latest candles
            for (let k = Math.max(0, candles.length - 5); k < candles.length; k++) {
                const sub = candles.slice(0, k + 1);
                
                // 1. CPR Breakout
                try {
                    const cprRes = evaluateCPRBreakoutPattern(sub, kd, { symbol: idx.symbol });
                    if (cprRes && cprRes.triggered) {
                        detectedSignals.push({
                            index: idx.symbol,
                            strategy: 'CPR_BO',
                            name: 'CPR Breakout',
                            time: candles[k].time.slice(11, 16),
                            action: cprRes.action,
                            spot: cprRes.entryPrice || lastC.close,
                            target: cprRes.target,
                            stopLoss: cprRes.stopLoss,
                            rr: cprRes.riskRewardRatio,
                            reasons: cprRes.reasons || [],
                            lotSize: idx.lotSize,
                            atmStep: idx.atmStep,
                        });
                    }
                } catch (e) {}

                // 2. RCBO
                try {
                    const rcboRes = evaluateRCBOPattern(sub, kd, { symbol: idx.symbol });
                    if (rcboRes && rcboRes.triggered) {
                        detectedSignals.push({
                            index: idx.symbol,
                            strategy: 'RCBO',
                            name: 'Range Contraction Breakout',
                            time: candles[k].time.slice(11, 16),
                            action: rcboRes.action,
                            spot: rcboRes.entryPrice || lastC.close,
                            target: rcboRes.target,
                            stopLoss: rcboRes.stopLoss,
                            rr: rcboRes.riskRewardRatio,
                            reasons: rcboRes.reasons || [],
                            lotSize: idx.lotSize,
                            atmStep: idx.atmStep,
                        });
                    }
                } catch (e) {}

                // 3. GCR (Green Candle Retracement / 8 EMA Bounce)
                try {
                    const gcrRes = evaluateGCRPattern(sub, kd, { symbol: idx.symbol });
                    if (gcrRes && gcrRes.triggered) {
                        detectedSignals.push({
                            index: idx.symbol,
                            strategy: 'GCR',
                            name: '8 EMA Retracement Bounce',
                            time: candles[k].time.slice(11, 16),
                            action: gcrRes.action,
                            spot: gcrRes.entryPrice || lastC.close,
                            target: gcrRes.target,
                            stopLoss: gcrRes.stopLoss,
                            rr: gcrRes.riskRewardRatio,
                            reasons: gcrRes.reasons || [],
                            lotSize: idx.lotSize,
                            atmStep: idx.atmStep,
                        });
                    }
                } catch (e) {}
            }

            await new Promise(r => setTimeout(r, 1600)); // Rate limit backoff
        }

        console.log(`\n======================================================================`);
        console.log(`[SCAN RESULTS] Signals Detected across NIFTY, BANKNIFTY & FINNIFTY: ${detectedSignals.length}`);
        console.log(`======================================================================`);

        detectedSignals.forEach((sig, idx) => {
            console.log(`\n👉 Signal #${idx + 1}: [${sig.index}] ${sig.name} (${sig.strategy})`);
            console.log(`   Time: ${sig.time} | Action: ${sig.action} | Spot: ${sig.spot}`);
            console.log(`   SL: ${sig.stopLoss} | Target: ${sig.target} | RR: ${sig.rr}`);
            console.log(`   Rationale: ${sig.reasons[0] || 'Pattern confirmed'}`);
        });

        return detectedSignals;
    } catch (err) {
        console.error('Scan Error:', err.message);
        return [];
    }
}

if (require.main === module) {
    scanAllIndices().then(() => process.exit(0));
}

module.exports = { scanAllIndices };

