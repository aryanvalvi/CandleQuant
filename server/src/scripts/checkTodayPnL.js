const fs = require('fs');
const path = require('path');
const { scanAllStrategies } = require('../strategies/masterEngine');
const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');

async function testTodayPerformance() {
    const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/.candles_NIFTY_1year.json'), 'utf-8'));
    const todayCandles = raw.fiveMinCandles.filter(c => c.time.startsWith('2026-11-13'));
    const prevDailyCandle = raw.dailyCandles.find(c => c.time.startsWith('2026-11-12')) || raw.dailyCandles[raw.dailyCandles.length - 2];

    const dailyOHLC = {
        open: prevDailyCandle.open,
        high: prevDailyCandle.high,
        low: prevDailyCandle.low,
        close: prevDailyCandle.close
    };

    console.log('--- TODAY (2026-11-13) SIMULATED TRADE EXECUTION ---');
    console.log(`Evaluating ${todayCandles.length} candles for NIFTY...`);

    let activeTrade = null;
    const executedTrades = [];
    const tradesTodayByStrat = {};

    for (let i = 0; i < todayCandles.length; i++) {
        const bar = todayCandles[i];
        const sub = todayCandles.slice(0, i + 1);
        const timeStr = bar.time.slice(11, 16);

        if (activeTrade) {
            let exitReason = null;
            let exitPrice = activeTrade.entryPrice;

            if (activeTrade.type === 'BUY_CE') {
                if (bar.high >= activeTrade.target) {
                    exitReason = 'TARGET_HIT';
                    exitPrice = activeTrade.target;
                } else if (bar.low <= activeTrade.stopLoss) {
                    exitReason = 'SL_HIT';
                    exitPrice = activeTrade.stopLoss;
                } else if (i >= todayCandles.length - 2 || timeStr >= '15:15') {
                    exitReason = 'TIME_EXIT (15:15)';
                    exitPrice = bar.close;
                }
            } else if (activeTrade.type === 'BUY_PE') {
                if (bar.low <= activeTrade.target) {
                    exitReason = 'TARGET_HIT';
                    exitPrice = activeTrade.target;
                } else if (bar.high >= activeTrade.stopLoss) {
                    exitReason = 'SL_HIT';
                    exitPrice = activeTrade.stopLoss;
                } else if (i >= todayCandles.length - 2 || timeStr >= '15:15') {
                    exitReason = 'TIME_EXIT (15:15)';
                    exitPrice = bar.close;
                }
            }

            if (exitReason) {
                const points = activeTrade.type === 'BUY_CE'
                    ? Number((exitPrice - activeTrade.entryPrice).toFixed(2))
                    : Number((activeTrade.entryPrice - exitPrice).toFixed(2));
                const pnl = Number((points * 25).toFixed(2));

                activeTrade.exitTime = bar.time;
                activeTrade.exitPrice = exitPrice;
                activeTrade.exitReason = exitReason;
                activeTrade.points = points;
                activeTrade.pnl = pnl;
                executedTrades.push(activeTrade);
                console.log(`[EXIT] ${activeTrade.tradeId} ${activeTrade.strategyId} at ${timeStr} | ExitPrice: ${exitPrice} | Reason: ${exitReason} | Points: ${points > 0 ? '+' : ''}${points} pts | PnL: ₹${pnl}`);
                activeTrade = null;
            }
            continue;
        }

        if (timeStr >= '14:30') continue;

        const scan = scanAllStrategies({
            candles: sub,
            dailyOHLC,
            config: { symbol: 'NIFTY' }
        });

        if (scan && scan.activeSignals && scan.activeSignals.length > 0) {
            const sig = scan.activeSignals[0];
            if (!tradesTodayByStrat[sig.strategyId]) {
                tradesTodayByStrat[sig.strategyId] = true;
                const entryPrice = sig.entryPrice || bar.close;
                const stopLoss = sig.primaryStopLoss || (sig.direction === 'BULLISH' ? entryPrice - 40 : entryPrice + 40);
                const target = sig.target || (sig.direction === 'BULLISH' ? entryPrice + 80 : entryPrice - 80);
                const type = sig.action === 'BUY_PE' ? 'BUY_PE' : 'BUY_CE';

                activeTrade = {
                    tradeId: `#BT-TODAY-${executedTrades.length + 1}`,
                    strategyId: sig.strategyId,
                    strategyName: sig.strategyName,
                    entryTime: bar.time,
                    type,
                    entryPrice: Number(entryPrice.toFixed(2)),
                    stopLoss: Number(stopLoss.toFixed(2)),
                    target: Number(target.toFixed(2)),
                    riskReward: sig.riskRewardRatio || 2.0
                };
                console.log(`[ENTRY] ${activeTrade.tradeId} ${sig.strategyId} ${type} at ${timeStr} | EntryPrice: ${entryPrice} | SL: ${stopLoss} | Target: ${target}`);
            }
        }
    }

    const totalPts = executedTrades.reduce((s, t) => s + t.points, 0);
    const totalPnl = executedTrades.reduce((s, t) => s + t.pnl, 0);
    console.log('\n--- SUMMARY FOR TODAY ---');
    console.log(`Total Trades: ${executedTrades.length}`);
    console.log(`Total Points: ${totalPts.toFixed(2)} pts`);
    console.log(`Total PnL (1 Lot NIFTY = 25 Qty): ₹${totalPnl.toFixed(2)}`);
}

testTodayPerformance().catch(console.error);

