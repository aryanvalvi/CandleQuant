const angelService = require('./angelService');
const { calculateCPR, calculateStandardPivots } = require('../utils/pivots');
const { calculateEMA } = require('../utils/indicators');
const { scanAllStrategies } = require('../strategies/masterEngine');
const fs = require('fs');
const path = require('path');

// 14 Strategies directory metadata
const STRATEGIES_LIST = [
    { id: 'ALL', name: 'All 14 Strategies Combined', category: 'Portfolio', description: 'Scans all 14 CPR & Price Action strategies simultaneously' },
    { id: 'CPR_BO', name: 'CPR Breakout (CPR BO)', category: 'Breakout', description: 'Directional breakout through CPR (Opened Above -> Breaks Down; Opened Below -> Breaks Up; Opened Inside -> First breakout). Strictly max 1 trade per day.' },
    { id: 'RCBO', name: 'Red Candle Breakout (RCBO)', category: 'Breakout', description: '1st Candle is Bearish Red. Trapped bears break UP above Candle 1 High (30-40% candle clearance) -> BUY_CE.' },
    { id: 'GCBO', name: 'Green Candle Breakout (GCBO)', category: 'Breakdown', description: '1st Candle is Bullish Green. Trapped bulls break DOWN below Candle 1 Low (30-40% candle clearance) -> BUY_PE.' },
    { id: 'GCR', name: 'Green Candle Retracement (GCR)', category: 'Retracement', description: '1st Candle is Bullish Green. Price retraces down into Support/CPR/20 EMA and confirms Bullish Pinbar/Hammer rejection -> BUY_CE.' },
    { id: 'RCR', name: 'Red Candle Retracement (RCR)', category: 'Retracement', description: '1st Candle is Bearish Red. Price retraces up into Resistance/CPR/20 EMA and confirms Bearish Pinbar/Shooting Star rejection -> BUY_PE.' },
    { id: 'OD', name: 'Open Drive Breakout (OD)', category: 'Opening Window', description: '9:15 AM first candle has zero/minimal wick and drives violently in one direction' },
    { id: 'ODR', name: 'Open Drive Rejection (ODR)', category: 'Opening Window', description: 'Opening candle tests key pivot/CPR and gets violently rejected back into range' },
    { id: 'PPT', name: 'Pivot Pressure Trade (PPT)', category: 'Opening Window', description: 'Opening candle traps traders against CPR cushion with strong pinbar rejection' },
    { id: 'GAP_REJECTION', name: 'Gap Rejection (Gap Fill)', category: 'Mean Reversion', description: 'Gap up/down gets rejected at prior day high/low and fills the opening gap' },
    { id: 'GAP_FILL_BO', name: 'Gap Fill Breakout', category: 'Breakout', description: 'Gap fill completed and price breaks out aggressively beyond the gap boundary' },
    { id: 'STAR', name: 'Morning / Evening Star', category: 'Reversal', description: '3-candle institutional reversal pattern at key pivot/CPR support or resistance' },
    { id: 'VCPR', name: 'Virgin CPR Reversal', category: 'Institutional', description: 'Reaction and rejection from untested Virgin CPR from previous trading sessions' },
    { id: 'M_REVERSAL', name: 'M Reversal (Double Top)', category: 'Reversal', description: 'Double top rejection at resistance/R1/R2 confirming neckline break' },
    { id: 'W_REVERSAL', name: 'W Reversal (Double Bottom)', category: 'Reversal', description: 'Double bottom bounce at support/S1/S2 confirming neckline break' }
];

const DISK_CACHE_DIR = path.resolve(__dirname, '../../data');
const candleCache = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour memory cache

function toUnixTimestamp(dateStr) {
    if (!dateStr) return 0;
    const d = new Date(dateStr);
    return Math.floor(d.getTime() / 1000);
}

function formatDate(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Fetch historical candles supporting both custom Date Ranges (Calendar) and daysCount
 * Implements instant memory and persistent disk caching.
 */
async function getCachedCandles({ symbol = 'NIFTY', fromDate = null, toDate = null, daysCount = 30 }) {
    let resolvedFrom = fromDate;
    let resolvedTo = toDate;

    if (!resolvedTo) {
        resolvedTo = formatDate(new Date());
    }
    if (!resolvedFrom) {
        const d = new Date();
        d.setDate(d.getDate() - (Number(daysCount) || 30));
        resolvedFrom = formatDate(d);
    }

    const cacheKey = `${symbol}_${resolvedFrom}_${resolvedTo}`;
    const diskCacheFile = path.join(DISK_CACHE_DIR, `.candles_${cacheKey}.json`);

    // 1. In-Memory Cache
    const memCached = candleCache.get(cacheKey);
    if (memCached && (Date.now() - memCached.timestamp < CACHE_TTL_MS)) {
        return memCached;
    }

    // 2. Exact Disk Cache
    try {
        if (fs.existsSync(diskCacheFile)) {
            const diskData = JSON.parse(fs.readFileSync(diskCacheFile, 'utf-8'));
            if (diskData && diskData.fiveMinCandles && diskData.fiveMinCandles.length > 0) {
                candleCache.set(cacheKey, diskData);
                return diskData;
            }
        }
    } catch (e) {}

    // 3. Check 1-Year Master Cache for NIFTY
    const master1YearFile = path.join(DISK_CACHE_DIR, `.candles_NIFTY_1year.json`);
    if (symbol === 'NIFTY' && fs.existsSync(master1YearFile)) {
        try {
            const masterData = JSON.parse(fs.readFileSync(master1YearFile, 'utf-8'));
            if (masterData && masterData.fiveMinCandles && masterData.fiveMinCandles.length > 0) {
                const firstCached = masterData.fiveMinCandles[0].time.split('T')[0];
                const lastCached = masterData.fiveMinCandles[masterData.fiveMinCandles.length - 1].time.split('T')[0];

                // If fully covered by the master file
                if (resolvedFrom >= firstCached && resolvedTo <= lastCached) {
                    const filtered5m = masterData.fiveMinCandles.filter(c => {
                        const dt = c.time.split('T')[0];
                        return dt >= resolvedFrom && dt <= resolvedTo;
                    });

                    // Daily candles need 5 extra days before fromDate for CPR calculations
                    const fromDateObj = new Date(resolvedFrom);
                    fromDateObj.setDate(fromDateObj.getDate() - 10);
                    const bufferFromStr = formatDate(fromDateObj);

                    const filteredDaily = (masterData.dailyCandles || []).filter(c => {
                        const dt = c.time.split('T')[0];
                        return dt >= bufferFromStr && dt <= resolvedTo;
                    });

                    if (filtered5m.length > 0) {
                        const data = { timestamp: Date.now(), dailyCandles: filteredDaily, fiveMinCandles: filtered5m };
                        candleCache.set(cacheKey, data);
                        try {
                            if (!fs.existsSync(DISK_CACHE_DIR)) fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
                            fs.writeFileSync(diskCacheFile, JSON.stringify(data));
                        } catch (e) {}
                        return data;
                    }
                }
            }
        } catch (e) {}
    }

    // 4. Download from Angel One SmartAPI in sequential slices
    console.log(`[BacktestEngine] Downloading historical candles from Angel One for ${symbol} (${resolvedFrom} to ${resolvedTo})...`);
    const fromDateObj = new Date(resolvedFrom);
    fromDateObj.setDate(fromDateObj.getDate() - 10); // Buffer for prior day CPR
    const toDateObj = new Date(resolvedTo);

    const fromDateStr = `${formatDate(fromDateObj)} 09:15`;
    const toDateStr = `${formatDate(toDateObj)} 15:30`;

    // Fetch Daily candles
    let dailyCandles = [];
    try {
        dailyCandles = await angelService.getCandleData(symbol, 'ONE_DAY', fromDateStr, toDateStr);
    } catch (err) {
        console.error('[BacktestEngine] Error fetching daily candles:', err.message);
    }

    // Fetch 5-Minute Candles (Chunked in 60-day slices)
    let fiveMinCandles = [];
    const candleMap = new Map();
    let currentEnd = new Date(toDateObj);

    while (currentEnd > fromDateObj) {
        let currentStart = new Date(currentEnd);
        currentStart.setDate(currentStart.getDate() - 60);
        if (currentStart < fromDateObj) currentStart = new Date(fromDateObj);

        const chunkFrom = `${formatDate(currentStart)} 09:15`;
        const chunkTo = `${formatDate(currentEnd)} 15:30`;

        try {
            const chunkData = await angelService.getCandleData(symbol, 'FIVE_MINUTE', chunkFrom, chunkTo);
            if (Array.isArray(chunkData)) {
                chunkData.forEach(c => candleMap.set(c.time, c));
            }
        } catch (err) {
            console.error(`[BacktestEngine] Error fetching 5m chunk (${chunkFrom} to ${chunkTo}):`, err.message);
        }

        currentEnd = new Date(currentStart);
        currentEnd.setDate(currentEnd.getDate() - 1);
        if (currentEnd <= fromDateObj) break;

        await new Promise(r => setTimeout(r, 600)); // Pacing between chunk requests
    }

    fiveMinCandles = Array.from(candleMap.values())
        .filter(c => {
            const dt = c.time.split('T')[0];
            return dt >= resolvedFrom && dt <= resolvedTo;
        })
        .sort((a, b) => new Date(a.time) - new Date(b.time));

    const data = {
        timestamp: Date.now(),
        dailyCandles,
        fiveMinCandles
    };

    candleCache.set(cacheKey, data);

    // Save to persistent disk cache
    try {
        if (!fs.existsSync(DISK_CACHE_DIR)) fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
        fs.writeFileSync(diskCacheFile, JSON.stringify(data));
        console.log(`[BacktestEngine] Saved ${fiveMinCandles.length} candles to cache: ${diskCacheFile}`);
    } catch (e) {}

    return data;
}

/**
 * Simulate Month-by-Month Compounding vs Fixed Equity Growth
 */
function simulateCompounding(trades, initialCapital = 10000, monthlyDeposit = 0, compoundingEnabled = true, lotMultiplier = 25) {
    const monthMap = {};
    trades.forEach(t => {
        const m = (t.date || t.entryTime).substring(0, 7); // 'YYYY-MM'
        if (!monthMap[m]) monthMap[m] = [];
        monthMap[m].push(t);
    });

    const sortedMonths = Object.keys(monthMap).sort();
    let currentCompoundedCapital = Number(initialCapital);
    let currentFixedCapital = Number(initialCapital);
    let totalDeposits = Number(initialCapital);

    const monthlyBreakdown = [];

    for (const m of sortedMonths) {
        const monthTrades = monthMap[m];
        const monthDeposit = monthlyBreakdown.length === 0 ? 0 : Number(monthlyDeposit);
        const startCapitalThisMonth = currentCompoundedCapital + monthDeposit;
        currentCompoundedCapital += monthDeposit;
        currentFixedCapital += monthDeposit;
        totalDeposits += monthDeposit;

        // Compounding lot sizing: 1 base lot + 1 additional lot for every ₹15,000 equity
        const lots = compoundingEnabled ? Math.max(1, Math.floor(currentCompoundedCapital / 15000)) : 1;
        const quantity = lots * lotMultiplier;

        let monthPoints = 0;
        let wins = 0;
        let losses = 0;

        monthTrades.forEach(t => {
            monthPoints += t.points;
            if (t.pnl > 0) wins++; else losses++;
        });

        const fixedPnl = Number((monthPoints * lotMultiplier).toFixed(2));
        const compoundedPnl = Number((monthPoints * lotMultiplier * lots).toFixed(2));

        currentCompoundedCapital = Number((currentCompoundedCapital + compoundedPnl).toFixed(2));
        currentFixedCapital = Number((currentFixedCapital + fixedPnl).toFixed(2));

        const baseForRoi = currentCompoundedCapital - compoundedPnl;
        const roiPct = baseForRoi > 0 ? Number(((compoundedPnl / baseForRoi) * 100).toFixed(1)) : 0;
        const nextMonthLots = compoundingEnabled ? Math.max(1, Math.floor(currentCompoundedCapital / 15000)) : 1;

        monthlyBreakdown.push({
            month: m,
            startCapital: Number(startCapitalThisMonth.toFixed(2)),
            depositAdded: monthDeposit,
            lots,
            quantity,
            nextMonthLots,
            nextMonthQuantity: nextMonthLots * lotMultiplier,
            tradesCount: monthTrades.length,
            wins,
            losses,
            winRate: monthTrades.length > 0 ? Number(((wins / monthTrades.length) * 100).toFixed(1)) : 0,
            points: Number(monthPoints.toFixed(1)),
            fixedPnl,
            compoundedPnl,
            endFixedBalance: currentFixedCapital,
            endCompoundedBalance: currentCompoundedCapital,
            monthlyRoiPct: roiPct
        });
    }

    const compoundedNetProfit = Number((currentCompoundedCapital - totalDeposits).toFixed(2));
    const compoundedRoiPct = totalDeposits > 0 ? Number(((compoundedNetProfit / totalDeposits) * 100).toFixed(1)) : 0;
    const fixedNetProfit = Number((currentFixedCapital - totalDeposits).toFixed(2));
    const fixedRoiPct = totalDeposits > 0 ? Number(((fixedNetProfit / totalDeposits) * 100).toFixed(1)) : 0;
    const nextLots = compoundingEnabled ? Math.max(1, Math.floor(currentCompoundedCapital / 15000)) : 1;

    return {
        initialCapital: Number(initialCapital),
        totalDeposits,
        finalCompoundedBalance: currentCompoundedCapital,
        compoundedNetProfit,
        compoundedRoiPct,
        finalFixedBalance: currentFixedCapital,
        fixedNetProfit,
        fixedRoiPct,
        nextCompoundedLots: nextLots,
        nextCompoundedQuantity: nextLots * lotMultiplier,
        compoundingAlpha: Number((currentCompoundedCapital - currentFixedCapital).toFixed(2)),
        compoundedMultiplier: totalDeposits > 0 ? Number((currentCompoundedCapital / totalDeposits).toFixed(2)) : 1,
        fixedMultiplier: totalDeposits > 0 ? Number((currentFixedCapital / totalDeposits).toFixed(2)) : 1,
        monthlyBreakdown
    };
}

/**
 * Master Visual Backtest Engine
 * Runs selected strategy/strategies on 5-minute candles over a calendar range or daysCount
 */
async function runVisualBacktest({
    symbol = 'NIFTY',
    strategyId = 'ALL',
    selectedStrategies = null,
    fromDate = null,
    toDate = null,
    daysCount = 30,
    initialCapital = 10000,
    monthlyDeposit = 0,
    compoundingEnabled = true
}) {
    // 1. Fetch Daily & 5-Minute Candles (Using Cache & SmartAPI)
    const { dailyCandles, fiveMinCandles } = await getCachedCandles({
        symbol,
        fromDate,
        toDate,
        daysCount
    });

    if (!dailyCandles || dailyCandles.length < 2) {
        throw new Error(`Insufficient daily candles available for ${symbol}`);
    }
    if (!fiveMinCandles || fiveMinCandles.length === 0) {
        throw new Error(`No 5-minute candles returned for ${symbol} in selected date range`);
    }

    // 2. Group 5-minute candles by day
    const candlesByDay = {};
    fiveMinCandles.forEach(c => {
        const dStr = c.time.split('T')[0];
        if (!candlesByDay[dStr]) candlesByDay[dStr] = [];
        candlesByDay[dStr].push(c);
    });

    const sortedDays = Object.keys(candlesByDay).sort();
    let activeDays = sortedDays;

    if (fromDate && toDate) {
        activeDays = sortedDays.filter(d => d >= fromDate && d <= toDate);
    } else if (daysCount) {
        activeDays = sortedDays.slice(-Number(daysCount));
    }

    // 3. Filter 5m candles to active days
    const active5mCandles = [];
    activeDays.forEach(d => {
        active5mCandles.push(...candlesByDay[d]);
    });

    // Calculate EMA series across active 5m candles
    const ema8Series = calculateEMA(active5mCandles, 8, 'close');
    const ema20Series = calculateEMA(active5mCandles, 20, 'close');

    const chartCandles = [];
    const ema8Data = [];
    const ema20Data = [];

    const levelLines = {
        pivot: [],
        tc: [],
        bc: [],
        r1: [],
        r2: [],
        s1: [],
        s2: [],
        pdh: [],
        pdl: []
    };

    const simulatedTrades = [];
    const chartMarkers = [];

    let tradeCounter = 1;
    const lotSize = symbol === 'BANKNIFTY' ? 15 : (symbol === 'FINNIFTY' ? 25 : 25);

    // Resolve strategies array
    let activeStrategyFilter = [];
    if (Array.isArray(selectedStrategies) && selectedStrategies.length > 0) {
        activeStrategyFilter = selectedStrategies;
    } else if (strategyId && strategyId !== 'ALL') {
        activeStrategyFilter = [strategyId];
    } else {
        activeStrategyFilter = ['ALL'];
    }

    // Process each trading day
    for (let dayIdx = 0; dayIdx < activeDays.length; dayIdx++) {
        const dayStr = activeDays[dayIdx];
        const dayCandles = candlesByDay[dayStr] || [];
        if (dayCandles.length === 0) continue;

        // Find yesterday's daily candle for CPR and standard pivots
        const currentDailyIndex = dailyCandles.findIndex(dc => dc.time.startsWith(dayStr));
        const prevDailyCandle = currentDailyIndex > 0 ? dailyCandles[currentDailyIndex - 1] : null;

        if (!prevDailyCandle) continue;

        const dailyOHLC = {
            open: prevDailyCandle.open,
            high: prevDailyCandle.high,
            low: prevDailyCandle.low,
            close: prevDailyCandle.close
        };

        const cpr = calculateCPR(dailyOHLC.high, dailyOHLC.low, dailyOHLC.close);
        const pivots = calculateStandardPivots(dailyOHLC.high, dailyOHLC.low, dailyOHLC.close);
        const pdh = dailyOHLC.high;
        const pdl = dailyOHLC.low;

        // Plot candles and level lines for this day
        for (let cIdx = 0; cIdx < dayCandles.length; cIdx++) {
            const candle = dayCandles[cIdx];
            const unixTime = toUnixTimestamp(candle.time);
            const globalIndex = active5mCandles.findIndex(ac => ac.time === candle.time);

            chartCandles.push({
                time: unixTime,
                open: Number(candle.open.toFixed(2)),
                high: Number(candle.high.toFixed(2)),
                low: Number(candle.low.toFixed(2)),
                close: Number(candle.close.toFixed(2)),
                volume: candle.volume || 0,
                isoTime: candle.time
            });

            if (globalIndex !== -1 && ema8Series[globalIndex] !== null) {
                ema8Data.push({ time: unixTime, value: Number(ema8Series[globalIndex].toFixed(2)) });
            }
            if (globalIndex !== -1 && ema20Series[globalIndex] !== null) {
                ema20Data.push({ time: unixTime, value: Number(ema20Series[globalIndex].toFixed(2)) });
            }

            // Plot key levels for each day's candles
            if (cIdx === 0 || cIdx === dayCandles.length - 1) {
                levelLines.pivot.push({ time: unixTime, value: Number(cpr.pivot.toFixed(2)) });
                levelLines.tc.push({ time: unixTime, value: Number(cpr.tc.toFixed(2)) });
                levelLines.bc.push({ time: unixTime, value: Number(cpr.bc.toFixed(2)) });
                levelLines.r1.push({ time: unixTime, value: Number(pivots.r1.toFixed(2)) });
                levelLines.r2.push({ time: unixTime, value: Number(pivots.r2.toFixed(2)) });
                levelLines.s1.push({ time: unixTime, value: Number(pivots.s1.toFixed(2)) });
                levelLines.s2.push({ time: unixTime, value: Number(pivots.s2.toFixed(2)) });
                levelLines.pdh.push({ time: unixTime, value: Number(pdh.toFixed(2)) });
                levelLines.pdl.push({ time: unixTime, value: Number(pdl.toFixed(2)) });
            }
        }

        // Intraday Trade Execution Simulation
        let activeTrade = null;
        const tradesTodayByStrategy = {};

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
                    activeTrade.exitUnix = currentBarTime;
                    activeTrade.exitPrice = Number(exitPrice.toFixed(2));
                    activeTrade.exitReason = exitReason;
                    activeTrade.points = points;
                    activeTrade.pnl = pnl;
                    activeTrade.status = pnl > 0 ? 'WIN' : 'LOSS';

                    // Add Exit Marker to chart
                    chartMarkers.push({
                        time: currentBarTime,
                        position: activeTrade.type === 'BUY_CE' ? 'aboveBar' : 'belowBar',
                        color: exitReason === 'TARGET_HIT' ? '#10b981' : (exitReason === 'SL_HIT' ? '#ef4444' : '#64748b'),
                        shape: exitReason === 'TARGET_HIT' ? 'circle' : (exitReason === 'SL_HIT' ? 'circle' : 'square'),
                        text: `${exitReason}: ${points >= 0 ? '+' : ''}${points} pts (₹${pnl})`
                    });

                    simulatedTrades.push(activeTrade);
                    activeTrade = null;
                }

                continue;
            }

            // Do not take new entries after 14:30
            if (timeParts >= '14:30') continue;

            // Scan strategies for this candle
            const scanResult = scanAllStrategies({
                candles: subCandles,
                dailyOHLC,
                config: { symbol }
            });

            if (scanResult && scanResult.activeSignals && scanResult.activeSignals.length > 0) {
                // Filter matching user's selected strategies
                let matchingSignal = null;
                if (activeStrategyFilter.includes('ALL')) {
                    matchingSignal = scanResult.activeSignals[0];
                } else {
                    matchingSignal = scanResult.activeSignals.find(s => activeStrategyFilter.includes(s.strategyId));
                }

                if (matchingSignal) {
                    // Strict Rule: Each strategy can only trigger ONCE per day to prevent over-trading
                    if (tradesTodayByStrategy[matchingSignal.strategyId]) {
                        continue;
                    }

                    tradesTodayByStrategy[matchingSignal.strategyId] = (tradesTodayByStrategy[matchingSignal.strategyId] || 0) + 1;

                    const tradeId = `#BT-${String(tradeCounter++).padStart(3, '0')}`;
                    const entryPrice = matchingSignal.entryPrice || currentBar.close;
                    const stopLoss = matchingSignal.primaryStopLoss || (matchingSignal.direction === 'BULLISH' ? entryPrice - 40 : entryPrice + 40);
                    const target = matchingSignal.target || (matchingSignal.direction === 'BULLISH' ? entryPrice + 80 : entryPrice - 80);
                    const type = matchingSignal.action === 'BUY_PE' ? 'BUY_PE' : 'BUY_CE';

                    activeTrade = {
                        tradeId,
                        strategyId: matchingSignal.strategyId,
                        strategyName: matchingSignal.strategyName,
                        symbol,
                        date: dayStr,
                        entryTime: currentBar.time,
                        entryUnix: currentBarTime,
                        type,
                        entryPrice: Number(entryPrice.toFixed(2)),
                        stopLoss: Number(stopLoss.toFixed(2)),
                        target: Number(target.toFixed(2)),
                        riskReward: matchingSignal.riskRewardRatio || 2.0,
                        reasons: matchingSignal.reasons || []
                    };

                    // Add Entry Marker to chart
                    chartMarkers.push({
                        time: currentBarTime,
                        position: type === 'BUY_CE' ? 'belowBar' : 'aboveBar',
                        color: type === 'BUY_CE' ? '#10b981' : '#ef4444',
                        shape: type === 'BUY_CE' ? 'arrowUp' : 'arrowDown',
                        text: `${tradeId} ${type} @ ${entryPrice.toFixed(1)} [${matchingSignal.strategyId}]`
                    });
                }
            }
        }
    }

    // Sort markers by time
    chartMarkers.sort((a, b) => a.time - b.time);

    // Calculate Strategy Leaderboard (Which trade ran well vs not)
    const strategyStatsMap = {};
    STRATEGIES_LIST.forEach(s => {
        if (s.id !== 'ALL') {
            strategyStatsMap[s.id] = {
                strategyId: s.id,
                strategyName: s.name,
                category: s.category,
                tradesCount: 0,
                wins: 0,
                losses: 0,
                totalPoints: 0,
                grossProfit: 0,
                grossLoss: 0,
                netPnl: 0,
                bestTrade: 0,
                worstTrade: 0
            };
        }
    });

    simulatedTrades.forEach(t => {
        const s = strategyStatsMap[t.strategyId];
        if (s) {
            s.tradesCount++;
            s.totalPoints += t.points;
            s.netPnl += t.pnl;
            if (t.pnl > 0) {
                s.wins++;
                s.grossProfit += t.pnl;
            } else {
                s.losses++;
                s.grossLoss += Math.abs(t.pnl);
            }
            if (t.pnl > s.bestTrade) s.bestTrade = t.pnl;
            if (t.pnl < s.worstTrade) s.worstTrade = t.pnl;
        }
    });

    const strategyLeaderboard = Object.values(strategyStatsMap)
        .filter(s => s.tradesCount > 0 || (Array.isArray(activeStrategyFilter) && activeStrategyFilter.includes(s.strategyId)))
        .map(s => {
            const wr = s.tradesCount > 0 ? Number(((s.wins / s.tradesCount) * 100).toFixed(1)) : 0;
            const pf = s.grossLoss > 0 ? Number((s.grossProfit / s.grossLoss).toFixed(2)) : (s.grossProfit > 0 ? 99 : 0);
            return {
                ...s,
                winRate: wr,
                profitFactor: pf,
                totalPoints: Number(s.totalPoints.toFixed(1)),
                grossProfit: Number(s.grossProfit.toFixed(2)),
                grossLoss: Number(s.grossLoss.toFixed(2)),
                netPnl: Number(s.netPnl.toFixed(2)),
                status: s.netPnl > 0 ? (wr >= 60 ? 'ELITE' : 'PROFITABLE') : (s.tradesCount === 0 ? 'NO_SIGNALS' : 'UNDERPERFORMING')
            };
        })
        .sort((a, b) => b.netPnl - a.netPnl);

    // Metrics summary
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
    let maxDrawdownCash = 0;
    simulatedTrades.forEach(t => {
        running += t.pnl;
        if (running > peak) peak = running;
        const drop = peak - running;
        if (drop > maxDrawdownCash) maxDrawdownCash = drop;
    });

    // Compounding Report
    const compoundingReport = simulateCompounding(
        simulatedTrades,
        initialCapital,
        monthlyDeposit,
        compoundingEnabled,
        lotSize
    );

    const periodLabel = fromDate && toDate
        ? `${fromDate} to ${toDate} (${activeDays.length} Trading Days)`
        : `${activeDays.length} Trading Days`;

    return {
        success: true,
        symbol,
        strategyId,
        selectedStrategies: activeStrategyFilter,
        strategyInfo: STRATEGIES_LIST.find(s => s.id === strategyId) || STRATEGIES_LIST[0],
        strategiesList: STRATEGIES_LIST,
        period: periodLabel,
        chartData: {
            candles: chartCandles,
            ema8: ema8Data,
            ema20: ema20Data,
            levels: levelLines,
            markers: chartMarkers
        },
        metrics: {
            totalTrades,
            wins,
            losses,
            winRate,
            totalPoints: Number(totalPoints.toFixed(2)),
            netPnl: Number(netPnl.toFixed(2)),
            profitFactor,
            maxDrawdown: Number(maxDrawdownCash.toFixed(2))
        },
        strategyLeaderboard,
        compoundingReport,
        trades: [...simulatedTrades].reverse() // Most recent first
    };
}

module.exports = {
    runVisualBacktest,
    STRATEGIES_LIST,
    getCachedCandles
};
