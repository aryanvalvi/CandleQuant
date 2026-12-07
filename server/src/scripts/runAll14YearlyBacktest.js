const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { calculateCPR, calculateStandardPivots } = require('../utils/pivots');
const { calculateEMA } = require('../utils/indicators');
const { scanAllStrategies } = require('../strategies/masterEngine');

const DISK_CACHE_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DISK_CACHE_DIR, '.candles_NIFTY_1year.json');

const STRATEGIES = [
    { id: 'CPR_BO', name: 'CPR Breakout (CPR BO)' },
    { id: 'RCBO', name: 'Red Candle Breakout (RCBO)' },
    { id: 'GCBO', name: 'Green Candle Breakout (GCBO)' },
    { id: 'RCR', name: 'Red Candle Retracement (RCR)' },
    { id: 'GCR', name: 'Green Candle Retracement (GCR)' },
    { id: 'OD', name: 'Open Drive Breakout (OD)' },
    { id: 'ODR', name: 'Open Drive Rejection (ODR)' },
    { id: 'PPT', name: 'Pivot Pressure Trade (PPT)' },
    { id: 'GAP_REJECTION', name: 'Gap Rejection' },
    { id: 'GAP_FILL_BO', name: 'Gap Fill Breakout' },
    { id: 'STAR', name: 'Morning / Evening Star' },
    { id: 'VCPR', name: 'Virgin CPR Reversal' },
    { id: 'M_REVERSAL', name: 'M Reversal (Double Top)' },
    { id: 'W_REVERSAL', name: 'W Reversal (Double Bottom)' }
];

function toUnixTimestamp(dateStr) {
    if (!dateStr) return 0;
    const d = new Date(dateStr);
    return Math.floor(d.getTime() / 1000);
}

function runStrategySimulation(stratId, dailyCandles, candlesByDay, activeDays, lotSize = 25) {
    const simulatedTrades = [];
    let tradeCounter = 1;

    for (let dayIdx = 0; dayIdx < activeDays.length; dayIdx++) {
        const dayStr = activeDays[dayIdx];
        const dayCandles = candlesByDay[dayStr] || [];
        if (dayCandles.length === 0) continue;

        const currentDailyIndex = dailyCandles.findIndex(dc => dc.time.startsWith(dayStr));
        const prevDailyCandle = currentDailyIndex > 0 ? dailyCandles[currentDailyIndex - 1] : null;
        if (!prevDailyCandle) continue;

        const dailyOHLC = {
            open: prevDailyCandle.open,
            high: prevDailyCandle.high,
            low: prevDailyCandle.low,
            close: prevDailyCandle.close
        };

        let activeTrade = null;
        let dayHasTrade = false;

        for (let i = 0; i < dayCandles.length; i++) {
            const subCandles = dayCandles.slice(0, i + 1);
            const currentBar = dayCandles[i];
            const currentBarTime = toUnixTimestamp(currentBar.time);
            const timeParts = currentBar.time.split('T')[1] ? currentBar.time.split('T')[1].substring(0, 5) : '';

            // Check if active trade exit condition is met
            if (activeTrade) {
                let exitReason = null;
                let exitPrice = activeTrade.entryPrice;

                if (activeTrade.type === 'BUY_CE') {
                    if (currentBar.high >= activeTrade.target) {
                        exitReason = 'TARGET_HIT';
                        exitPrice = activeTrade.target;
                    } else if (currentBar.low <= activeTrade.stopLoss) {
                        exitReason = 'SL_HIT';
                        exitPrice = activeTrade.stopLoss;
                    } else if (i >= dayCandles.length - 2 || timeParts >= '15:15') {
                        exitReason = 'TIME_EXIT';
                        exitPrice = currentBar.close;
                    }
                } else if (activeTrade.type === 'BUY_PE') {
                    if (currentBar.low <= activeTrade.target) {
                        exitReason = 'TARGET_HIT';
                        exitPrice = activeTrade.target;
                    } else if (currentBar.high >= activeTrade.stopLoss) {
                        exitReason = 'SL_HIT';
                        exitPrice = activeTrade.stopLoss;
                    } else if (i >= dayCandles.length - 2 || timeParts >= '15:15') {
                        exitReason = 'TIME_EXIT';
                        exitPrice = currentBar.close;
                    }
                }

                if (exitReason) {
                    const points = activeTrade.type === 'BUY_CE'
                        ? Number((exitPrice - activeTrade.entryPrice).toFixed(2))
                        : Number((activeTrade.entryPrice - exitPrice).toFixed(2));
                    const pnl = Number((points * lotSize).toFixed(2));

                    activeTrade.exitTime = currentBar.time;
                    activeTrade.exitPrice = Number(exitPrice.toFixed(2));
                    activeTrade.exitReason = exitReason;
                    activeTrade.points = points;
                    activeTrade.pnl = pnl;
                    activeTrade.status = pnl > 0 ? 'WIN' : 'LOSS';

                    simulatedTrades.push(activeTrade);
                    activeTrade = null;
                }
                continue;
            }

            if (timeParts >= '14:30') continue;
            if (dayHasTrade) continue;

            // Scan strategies
            const scanResult = scanAllStrategies({
                candles: subCandles,
                dailyOHLC,
                config: { symbol: 'NIFTY' }
            });

            if (scanResult && scanResult.activeSignals && scanResult.activeSignals.length > 0) {
                let matchingSignal = null;
                if (stratId === 'ALL') {
                    matchingSignal = scanResult.activeSignals[0];
                } else {
                    matchingSignal = scanResult.activeSignals.find(s => s.strategyId === stratId);
                }

                if (matchingSignal) {
                    dayHasTrade = true;
                    const tradeId = `#BT-${String(tradeCounter++).padStart(3, '0')}`;
                    const entryPrice = matchingSignal.entryPrice || currentBar.close;
                    const stopLoss = matchingSignal.primaryStopLoss || (matchingSignal.direction === 'BULLISH' ? entryPrice - 40 : entryPrice + 40);
                    const target = matchingSignal.target || (matchingSignal.direction === 'BULLISH' ? entryPrice + 80 : entryPrice - 80);
                    const type = matchingSignal.action === 'BUY_PE' ? 'BUY_PE' : 'BUY_CE';

                    activeTrade = {
                        tradeId,
                        strategyId: matchingSignal.strategyId,
                        strategyName: matchingSignal.strategyName,
                        symbol: 'NIFTY',
                        date: dayStr,
                        month: dayStr.substring(0, 7), // YYYY-MM
                        entryTime: currentBar.time,
                        type,
                        entryPrice: Number(entryPrice.toFixed(2)),
                        stopLoss: Number(stopLoss.toFixed(2)),
                        target: Number(target.toFixed(2)),
                        riskReward: matchingSignal.riskRewardRatio || 2.0
                    };
                }
            }
        }
    }

    // Performance Calculations
    const totalTrades = simulatedTrades.length;
    const wins = simulatedTrades.filter(t => t.pnl > 0).length;
    const losses = simulatedTrades.filter(t => t.pnl <= 0).length;
    const winRate = totalTrades > 0 ? Number(((wins / totalTrades) * 100).toFixed(1)) : 0;
    const totalPoints = simulatedTrades.reduce((sum, t) => sum + t.points, 0);
    const netPnl = simulatedTrades.reduce((sum, t) => sum + t.pnl, 0);

    const grossProfit = simulatedTrades.filter(t => t.pnl > 0).reduce((sum, t) => sum + t.pnl, 0);
    const grossLoss = Math.abs(simulatedTrades.filter(t => t.pnl < 0).reduce((sum, t) => sum + t.pnl, 0));
    const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : (grossProfit > 0 ? 99 : 0);

    // Max Drawdown calculation
    let peak = 0;
    let running = 0;
    let maxDrawdown = 0;
    simulatedTrades.forEach(t => {
        running += t.pnl;
        if (running > peak) peak = running;
        const drop = peak - running;
        if (drop > maxDrawdown) maxDrawdown = drop;
    });

    // Monthly Breakdown
    const monthlyMap = {};
    simulatedTrades.forEach(t => {
        const m = t.month;
        if (!monthlyMap[m]) {
            monthlyMap[m] = { trades: 0, wins: 0, losses: 0, points: 0, pnl: 0 };
        }
        monthlyMap[m].trades++;
        if (t.pnl > 0) monthlyMap[m].wins++;
        else monthlyMap[m].losses++;
        monthlyMap[m].points = Number((monthlyMap[m].points + t.points).toFixed(2));
        monthlyMap[m].pnl = Number((monthlyMap[m].pnl + t.pnl).toFixed(2));
    });

    return {
        strategyId: stratId,
        totalTrades,
        wins,
        losses,
        winRate,
        totalPoints: Number(totalPoints.toFixed(2)),
        netPnl: Number(netPnl.toFixed(2)),
        grossProfit: Number(grossProfit.toFixed(2)),
        grossLoss: Number(grossLoss.toFixed(2)),
        profitFactor,
        maxDrawdown: Number(maxDrawdown.toFixed(2)),
        monthlyBreakdown: monthlyMap,
        trades: simulatedTrades
    };
}

async function runAll() {
    console.log('--- Loading Historical Dataset ---');
    if (!fs.existsSync(DATA_FILE)) {
        console.error(`Dataset not found at ${DATA_FILE}. Wait for download to finish.`);
        process.exit(1);
    }

    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    const dailyCandles = raw.dailyCandles;
    const fiveMinCandles = raw.fiveMinCandles;

    console.log(`Loaded ${dailyCandles.length} daily candles and ${fiveMinCandles.length} 5m candles.`);

    // Group 5m candles by day
    const candlesByDay = {};
    fiveMinCandles.forEach(c => {
        const dStr = c.time.split('T')[0];
        if (!candlesByDay[dStr]) candlesByDay[dStr] = [];
        candlesByDay[dStr].push(c);
    });

    const allDays = Object.keys(candlesByDay).sort();
    // Filter to Oct 2025 - Oct 2026 (or Nov 2026)
    const activeDays = allDays.filter(d => d >= '2025-10-01' && d <= '2026-11-13');
    console.log(`Evaluating ${activeDays.length} trading days (from ${activeDays[0]} to ${activeDays[activeDays.length - 1]})...\n`);

    const results = [];
    const INITIAL_CAPITAL = 40000;
    const LOT_SIZE = 25;

    console.log('='.repeat(100));
    console.log('RUNNING BACKTEST ACROSS ALL 14 STRATEGIES (NIFTY 50 | 1 LOT = 25 QTY | ₹40,000 CAPITAL)');
    console.log('='.repeat(100));

    // Run each of the 14 strategies
    for (const strat of STRATEGIES) {
        process.stdout.write(`Testing [${strat.id.padEnd(14)}] ${strat.name.padEnd(32)} ... `);
        const res = runStrategySimulation(strat.id, dailyCandles, candlesByDay, activeDays, LOT_SIZE);
        res.name = strat.name;
        res.roi = Number(((res.netPnl / INITIAL_CAPITAL) * 100).toFixed(1));
        res.maxDrawdownPct = Number(((res.maxDrawdown / INITIAL_CAPITAL) * 100).toFixed(1));
        results.push(res);
        console.log(`Trades: ${String(res.totalTrades).padStart(3)} | WinRate: ${(res.winRate + '%').padStart(5)} | Points: ${String(res.totalPoints).padStart(8)} | Net PnL: ₹${String(res.netPnl).padStart(9)} | PF: ${String(res.profitFactor).padStart(5)} | MaxDD: ₹${res.maxDrawdown}`);
    }

    // Also run Portfolio Combined (ALL)
    console.log('-'.repeat(100));
    process.stdout.write(`Testing [ALL]            Portfolio Combined (First Signal of Day) ... `);
    const portfolioRes = runStrategySimulation('ALL', dailyCandles, candlesByDay, activeDays, LOT_SIZE);
    portfolioRes.name = 'All 14 Strategies Combined (1 Trade/Day)';
    portfolioRes.roi = Number(((portfolioRes.netPnl / INITIAL_CAPITAL) * 100).toFixed(1));
    portfolioRes.maxDrawdownPct = Number(((portfolioRes.maxDrawdown / INITIAL_CAPITAL) * 100).toFixed(1));
    console.log(`Trades: ${String(portfolioRes.totalTrades).padStart(3)} | WinRate: ${(portfolioRes.winRate + '%').padStart(5)} | Points: ${String(portfolioRes.totalPoints).padStart(8)} | Net PnL: ₹${String(portfolioRes.netPnl).padStart(9)} | PF: ${String(portfolioRes.profitFactor).padStart(5)} | MaxDD: ₹${portfolioRes.maxDrawdown}`);

    // Combined Sum of all individual strategies traded concurrently
    const allTradesCombined = [];
    results.forEach(r => allTradesCombined.push(...r.trades));
    allTradesCombined.sort((a, b) => new Date(a.entryTime) - new Date(b.entryTime));

    let concurrentPeak = 0;
    let concurrentRunning = 0;
    let concurrentMaxDD = 0;
    const concurrentMonthly = {};

    allTradesCombined.forEach(t => {
        concurrentRunning += t.pnl;
        if (concurrentRunning > concurrentPeak) concurrentPeak = concurrentRunning;
        const drop = concurrentPeak - concurrentRunning;
        if (drop > concurrentMaxDD) concurrentMaxDD = drop;

        const m = t.month;
        if (!concurrentMonthly[m]) concurrentMonthly[m] = { trades: 0, wins: 0, losses: 0, pnl: 0, points: 0 };
        concurrentMonthly[m].trades++;
        if (t.pnl > 0) concurrentMonthly[m].wins++;
        else concurrentMonthly[m].losses++;
        concurrentMonthly[m].points = Number((concurrentMonthly[m].points + t.points).toFixed(2));
        concurrentMonthly[m].pnl = Number((concurrentMonthly[m].pnl + t.pnl).toFixed(2));
    });

    const totalConcurrentProfit = Number(concurrentRunning.toFixed(2));
    const totalConcurrentTrades = allTradesCombined.length;
    const totalConcurrentWins = allTradesCombined.filter(t => t.pnl > 0).length;

    // Collect all active months
    const allMonths = Array.from(new Set(activeDays.map(d => d.substring(0, 7)))).sort();

    // Prepare complete export object
    const finalReport = {
        period: {
            start: activeDays[0],
            end: activeDays[activeDays.length - 1],
            tradingDays: activeDays.length,
            monthsCount: allMonths.length
        },
        initialCapital: INITIAL_CAPITAL,
        lotSize: LOT_SIZE,
        strategies: results,
        portfolioFirstSignal: portfolioRes,
        portfolioConcurrent: {
            totalTrades: totalConcurrentTrades,
            wins: totalConcurrentWins,
            losses: totalConcurrentTrades - totalConcurrentWins,
            winRate: Number(((totalConcurrentWins / totalConcurrentTrades) * 100).toFixed(1)),
            netPnl: totalConcurrentProfit,
            roi: Number(((totalConcurrentProfit / INITIAL_CAPITAL) * 100).toFixed(1)),
            maxDrawdown: Number(concurrentMaxDD.toFixed(2)),
            maxDrawdownPct: Number(((concurrentMaxDD / INITIAL_CAPITAL) * 100).toFixed(1)),
            monthlyBreakdown: concurrentMonthly
        },
        months: allMonths
    };

    const REPORT_FILE = path.join(DISK_CACHE_DIR, 'yearly_backtest_report_14_strategies.json');
    fs.writeFileSync(REPORT_FILE, JSON.stringify(finalReport, null, 2));
    console.log(`\n✓ Full JSON report saved to: ${REPORT_FILE}`);
}

runAll().catch(console.error);

