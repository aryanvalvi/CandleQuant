const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const angelService = require('../services/angelService');
const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');

const INDICES = [
    { symbol: 'NIFTY', lotSize: 25 },
    { symbol: 'BANKNIFTY', lotSize: 15 },
    { symbol: 'FINNIFTY', lotSize: 25 }
];

async function checkAllIndicesToday() {
    console.log('=== CHECKING ALL 3 INDICES TODAY (2026-11-13) ===');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✓ Connected to MongoDB Atlas');

    await angelService.ensureAuthenticated();
    console.log('✓ Angel One Authenticated\n');

    const todayStr = '2026-11-13';
    const allResults = [];

    for (const idx of INDICES) {
        console.log(`\n========================================`);
        console.log(`Evaluating ${idx.symbol} (Lot Size: ${idx.lotSize})...`);
        console.log(`========================================`);

        // 1. Get Key Levels for today
        const levels = await marketLevelsService.getLevels(idx.symbol, todayStr);
        if (!levels || !levels.yesterdayOHLC) {
            console.log(`❌ Failed to retrieve key levels for ${idx.symbol}`);
            continue;
        }

        console.log(`Yesterday OHLC: H=${levels.yesterdayOHLC.high} | L=${levels.yesterdayOHLC.low} | C=${levels.yesterdayOHLC.close}`);
        console.log(`Today CPR: Pivot=${levels.cpr?.pivot} | TC=${levels.cpr?.tc} | BC=${levels.cpr?.bc}`);

        // 2. Fetch today's 5m candles
        let candles = [];
        try {
            candles = await angelService.getCandleData(idx.symbol, 'FIVE_MINUTE', `${todayStr} 09:15`, `${todayStr} 15:30`);
        } catch (e) {
            console.error(`Error fetching candles for ${idx.symbol}:`, e.message);
        }

        console.log(`Retrieved ${candles ? candles.length : 0} 5-minute candles for today.`);
        if (!candles || candles.length === 0) continue;

        // 3. Walk forward through the day
        let activeTrade = null;
        const trades = [];
        const tradesTodayByStrat = {};

        for (let i = 0; i < candles.length; i++) {
            const bar = candles[i];
            const sub = candles.slice(0, i + 1);
            const timeStr = bar.time.slice(11, 16);

            // Exit evaluation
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
                    } else if (i >= candles.length - 2 || timeStr >= '15:15') {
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
                    } else if (i >= candles.length - 2 || timeStr >= '15:15') {
                        exitReason = 'TIME_EXIT (15:15)';
                        exitPrice = bar.close;
                    }
                }

                if (exitReason) {
                    const points = activeTrade.type === 'BUY_CE'
                        ? Number((exitPrice - activeTrade.entryPrice).toFixed(2))
                        : Number((activeTrade.entryPrice - exitPrice).toFixed(2));
                    const pnl = Number((points * idx.lotSize).toFixed(2));

                    activeTrade.exitTime = bar.time;
                    activeTrade.exitPrice = exitPrice;
                    activeTrade.exitReason = exitReason;
                    activeTrade.points = points;
                    activeTrade.pnl = pnl;
                    activeTrade.status = pnl > 0 ? 'WIN' : 'LOSS';
                    trades.push(activeTrade);

                    console.log(`  [EXIT] ${activeTrade.tradeId} ${activeTrade.strategyId} at ${timeStr} | Exit: ${exitPrice} | ${exitReason} | Points: ${points > 0 ? '+' : ''}${points} pts | PnL: ₹${pnl}`);
                    activeTrade = null;
                }
                continue;
            }

            if (timeStr >= '14:30') continue;

            // Strategy Scan
            const scan = scanAllStrategies({
                candles: sub,
                dailyOHLC: levels.yesterdayOHLC,
                config: { symbol: idx.symbol, minRiskReward: 2.0, slBuffer: 10 }
            });

            if (scan && scan.activeSignals && scan.activeSignals.length > 0) {
                for (const sig of scan.activeSignals) {
                    if (!tradesTodayByStrat[sig.strategyId]) {
                        tradesTodayByStrat[sig.strategyId] = true;
                        const entryPrice = sig.entryPrice || bar.close;
                        const defaultSL = idx.symbol === 'BANKNIFTY' ? 80 : 35;
                        const defaultTarget = idx.symbol === 'BANKNIFTY' ? 160 : 70;
                        const stopLoss = sig.primaryStopLoss || (sig.direction === 'BULLISH' ? entryPrice - defaultSL : entryPrice + defaultSL);
                        const target = sig.target || (sig.direction === 'BULLISH' ? entryPrice + defaultTarget : entryPrice - defaultTarget);
                        const type = sig.action === 'BUY_PE' ? 'BUY_PE' : 'BUY_CE';

                        activeTrade = {
                            tradeId: `#${idx.symbol}-${trades.length + 1}`,
                            symbol: idx.symbol,
                            strategyId: sig.strategyId,
                            strategyName: sig.strategyName,
                            entryTime: bar.time,
                            type,
                            entryPrice: Number(entryPrice.toFixed(2)),
                            stopLoss: Number(stopLoss.toFixed(2)),
                            target: Number(target.toFixed(2)),
                            riskReward: sig.riskRewardRatio || 2.0
                        };

                        console.log(`  [ENTRY] ${activeTrade.tradeId} ${sig.strategyId} ${type} at ${timeStr} | Entry: ${entryPrice} | SL: ${stopLoss} | Target: ${target}`);
                        break; // take first valid setup
                    }
                }
            }
        }

        const totalPts = trades.reduce((s, t) => s + t.points, 0);
        const totalPnl = trades.reduce((s, t) => s + t.pnl, 0);
        const wins = trades.filter(t => t.pnl > 0).length;

        console.log(`\n>>> Summary for ${idx.symbol}:`);
        console.log(`    Trades: ${trades.length} | Wins: ${wins} | Losses: ${trades.length - wins}`);
        console.log(`    Net Points: ${totalPts.toFixed(2)} pts`);
        console.log(`    Net PnL: ₹${totalPnl.toFixed(2)}`);

        allResults.push({
            symbol: idx.symbol,
            tradesCount: trades.length,
            wins,
            losses: trades.length - wins,
            points: Number(totalPts.toFixed(2)),
            pnl: Number(totalPnl.toFixed(2)),
            trades
        });
    }

    console.log('\n' + '='.repeat(80));
    console.log('GRAND PORTFOLIO SUMMARY ACROSS ALL 3 INDICES FOR TODAY (2026-11-13)');
    console.log('='.repeat(80));
    console.table(allResults.map(r => ({
        Index: r.symbol,
        Trades: r.tradesCount,
        'W / L': `${r.wins}W / ${r.losses}L`,
        Points: `${r.points > 0 ? '+' : ''}${r.points} pts`,
        'Net PnL (₹)': `₹${r.pnl > 0 ? '+' : ''}${r.pnl}`
    })));

    const grandPnl = allResults.reduce((s, r) => s + r.pnl, 0);
    const grandTrades = allResults.reduce((s, r) => s + r.tradesCount, 0);
    const grandWins = allResults.reduce((s, r) => s + r.wins, 0);
    console.log(`Combined Across 3 Indices: ${grandTrades} Trades | ${grandWins}W / ${grandTrades - grandWins}L | Total P&L: ₹${grandPnl.toFixed(2)}`);

    process.exit(0);
}

checkAllIndicesToday().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
});

