/**
 * Master Backtesting Engine for 14 Core Day-Trading Strategies
 * 
 * Simulates real-time 5-minute candle evaluation across historical sessions,
 * models trade execution, target/SL hit detection, intraday square-off,
 * and compiles comprehensive performance metrics and strategy ranking.
 */

const fs = require('fs');
const path = require('path');
const { calculateCPR, calculateStandardPivots, buildAllKeyLevels } = require('../utils/pivots');

// Import all 14 strategies
const { evaluateODPattern } = require('../strategies/odPattern');
const { evaluateODRPattern } = require('../strategies/odrPattern');
const { evaluatePPTPattern } = require('../strategies/pptPattern');
const { evaluateStarPattern } = require('../strategies/starPattern');
const { evaluateVirginCPRReversal } = require('../strategies/virginCprPattern');
const { evaluateRCRPattern, evaluateGCRPattern } = require('../strategies/candleRetracementPattern');
const { evaluateGapRejectionPattern } = require('../strategies/gapRejectionPattern');
const { evaluateCPRBreakoutPattern } = require('../strategies/cprBreakoutPattern');
const { evaluateGapFillBreakoutPattern } = require('../strategies/gapFillBreakoutPattern');
const { evaluateMReversalPattern, evaluateWReversalPattern } = require('../strategies/mwReversalPattern');
const { evaluateRCBOPattern, evaluateGCBOPattern } = require('../strategies/rcboPattern');

const STRATEGY_DEFINITIONS = [
    { id: 'OD', name: 'Strategy 1: OD Pattern (Open Drive)', evalFn: (c, kd, cfg) => evaluateODPattern(c[0], kd, cfg), candle1Only: true },
    { id: 'ODR', name: 'Strategy 2: ODR Pattern (Open Drive Rejection)', evalFn: (c, kd, cfg) => evaluateODRPattern(c, kd, cfg), maxCandleIndex: 5 },
    { id: 'PPT', name: 'Strategy 3: PPT Pattern (Pivot Pressure Trade)', evalFn: (c, kd, cfg) => evaluatePPTPattern(c[0], kd, cfg), candle1Only: true },
    { id: 'STAR', name: 'Strategy 4: Evening & Morning Star', evalFn: (c, kd, cfg) => evaluateStarPattern(c, kd, cfg), maxCandleIndex: 6 },
    { id: 'VCPR', name: 'Strategy 5: Virgin CPR Reversal', evalFn: (c, kd, cfg) => evaluateVirginCPRReversal(c, kd, cfg) },
    { id: 'RCR', name: 'Strategy 6: RCR (Red Candle Retracement)', evalFn: (c, kd, cfg) => evaluateRCRPattern(c, kd, cfg), maxCandleIndex: 25 },
    { id: 'GCR', name: 'Strategy 7: GCR (Green Candle Retracement)', evalFn: (c, kd, cfg) => evaluateGCRPattern(c, kd, cfg), maxCandleIndex: 25 },
    { id: 'GAP_REJECTION', name: 'Strategy 8: Gap Rejection (Gap Fill)', evalFn: (c, kd, cfg) => evaluateGapRejectionPattern(c, kd, cfg), maxCandleIndex: 8 },
    { id: 'CPR_BO', name: 'Strategy 9: CPR Breakout (CPR BO)', evalFn: (c, kd, cfg) => evaluateCPRBreakoutPattern(c, kd, cfg), minCandleIndex: 4 },
    { id: 'GAP_FILL_BO', name: 'Strategy 10: Gap Fill Breakout', evalFn: (c, kd, cfg) => evaluateGapFillBreakoutPattern(c, kd, cfg), minCandleIndex: 5 },
    { id: 'M_REVERSAL', name: 'Strategy 11: M Reversal (Double Top)', evalFn: (c, kd, cfg) => evaluateMReversalPattern(c, kd, cfg), minCandleIndex: 12 },
    { id: 'W_REVERSAL', name: 'Strategy 12: W Reversal (Double Bottom)', evalFn: (c, kd, cfg) => evaluateWReversalPattern(c, kd, cfg), minCandleIndex: 12 },
    { id: 'RCBO', name: 'Strategy 13: RCBO (Red Candle Breakout)', evalFn: (c, kd, cfg) => evaluateRCBOPattern(c, kd, cfg), minCandleIndex: 4 },
    { id: 'GCBO', name: 'Strategy 14: GCBO (Green Candle Breakdown)', evalFn: (c, kd, cfg) => evaluateGCBOPattern(c, kd, cfg), minCandleIndex: 4 }
];

/**
 * Runs a backtest across all historical trading days
 * 
 * @param {Array<object>} historicalDays - Array of day session objects { date, sessionOHLC, priorDailyOHLC, candles }
 * @param {object} config - Backtest parameters { symbol, minRiskReward, slBuffer, lotSize }
 * @returns {object} Full backtest results with performance metrics and ranking
 */
function runBacktest(historicalDays, config = {}) {
    const {
        symbol = 'NIFTY',
        minRiskReward = 2.0,
        slBuffer = 10,
        lotSize = 25, // Nifty = 25, BankNifty = 15
        squareOffHour = 15,
        squareOffMinute = 15,
        allowedStrategies = null,
        trailToBreakeven = false,
        staleExitMinutes = 0
    } = config;

    const allowedSet = Array.isArray(allowedStrategies) ? new Set(allowedStrategies) : null;

    console.log(`\n============================================================`);
    console.log(`[BacktestEngine] Running backtest for ${symbol}`);
    console.log(`[BacktestEngine] Sessions: ${historicalDays.length} days | Min R:R: ${minRiskReward}:1`);
    console.log(`============================================================\n`);

    const trades = [];
    let tradeCounter = 0;

    for (let dayIdx = 0; dayIdx < historicalDays.length; dayIdx++) {
        const day = historicalDays[dayIdx];

        // Skip session if no prior day OHLC available (needed for CPR)
        if (!day.priorDailyOHLC) {
            continue;
        }

        const dailyOHLC = day.priorDailyOHLC;
        const keyData = {
            dailyOHLC,
            symbol,
            historicalSessions: historicalDays.slice(0, dayIdx) // For Virgin CPR
        };

        const dayCandles = day.candles;
        // Track strategies executed today to avoid duplicate entries for same setup on same day
        const strategiesFiredToday = new Set();

        // Step candle-by-candle through the day (09:15 to 15:30)
        for (let k = 0; k < dayCandles.length; k++) {
            const candlesUpToNow = dayCandles.slice(0, k + 1);
            const currentCandle = dayCandles[k];

            // Don't take new entries in last 30 minutes of market
            const candleDate = new Date(currentCandle.time);
            if (candleDate.getHours() >= 15 && candleDate.getMinutes() >= 0) {
                continue;
            }

            for (const stratDef of STRATEGY_DEFINITIONS) {
                if (allowedSet && !allowedSet.has(stratDef.id)) {
                    continue;
                }

                if (strategiesFiredToday.has(stratDef.id)) {
                    continue;
                }

                if (stratDef.candle1Only && k !== 0) {
                    continue;
                }

                if (stratDef.maxCandleIndex !== undefined && k > stratDef.maxCandleIndex) {
                    continue;
                }

                if (stratDef.minCandleIndex !== undefined && k < stratDef.minCandleIndex) {
                    continue;
                }

                try {
                    const result = stratDef.evalFn(candlesUpToNow, keyData, {
                        minRiskReward,
                        slBuffer,
                        symbol
                    });

                    if (result && result.triggered) {
                        strategiesFiredToday.add(stratDef.id);
                        tradeCounter++;

                        // Register active trade
                        const activeTrade = {
                            id: tradeCounter,
                            date: day.date,
                            strategyId: stratDef.id,
                            strategyName: stratDef.name,
                            action: result.action,
                            direction: result.direction,
                            entryIndex: k,
                            entryTime: currentCandle.time,
                            entryPrice: result.entryPrice,
                            stopLoss: result.stopLoss,
                            target: result.target,
                            riskPoints: result.riskPoints,
                            rewardPoints: result.rewardPoints,
                            riskRewardRatio: result.riskRewardRatio,
                            reasons: result.reasons
                        };

                        // Simulate trade forward through future candles of this day
                        let exitFound = false;
                        let isBreakevenActive = false;
                        let currentSL = activeTrade.stopLoss;
                        const entryT = new Date(activeTrade.entryTime).getTime();

                        for (let j = k + 1; j < dayCandles.length; j++) {
                            const forwardCandle = dayCandles[j];
                            const forwardDate = new Date(forwardCandle.time);
                            const elapsedMinutes = (forwardDate.getTime() - entryT) / (1000 * 60);

                            // Intraday Square-off condition at 15:15
                            const isSquareOffTime = forwardDate.getHours() > squareOffHour || 
                                (forwardDate.getHours() === squareOffHour && forwardDate.getMinutes() >= squareOffMinute);

                            if (activeTrade.direction === 'BULLISH') {
                                // Long Trade (BUY_CE)
                                const isTargetHit = forwardCandle.high >= activeTrade.target;
                                const isSLHit = forwardCandle.low <= currentSL;

                                if (isSLHit && isTargetHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = currentSL;
                                    activeTrade.exitReason = isBreakevenActive ? 'BREAKEVEN_SL_HIT' : 'STOP_LOSS_HIT';
                                    activeTrade.outcome = isBreakevenActive ? 'BREAKEVEN' : 'LOSS';
                                    activeTrade.pnlPoints = isBreakevenActive ? 0 : -activeTrade.riskPoints;
                                    exitFound = true;
                                    break;
                                } else if (isTargetHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = activeTrade.target;
                                    activeTrade.exitReason = 'TARGET_HIT';
                                    activeTrade.outcome = 'WIN';
                                    activeTrade.pnlPoints = activeTrade.rewardPoints;
                                    exitFound = true;
                                    break;
                                } else if (isSLHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = currentSL;
                                    activeTrade.exitReason = isBreakevenActive ? 'BREAKEVEN_SL_HIT' : 'STOP_LOSS_HIT';
                                    activeTrade.outcome = isBreakevenActive ? 'BREAKEVEN' : 'LOSS';
                                    activeTrade.pnlPoints = isBreakevenActive ? 0 : -activeTrade.riskPoints;
                                    exitFound = true;
                                    break;
                                }

                                // Breakeven Trail: If this candle reached >= 1R favorable move, update SL for future candles!
                                if (trailToBreakeven && !isBreakevenActive) {
                                    if (forwardCandle.high >= (activeTrade.entryPrice + activeTrade.riskPoints)) {
                                        isBreakevenActive = true;
                                        currentSL = activeTrade.entryPrice;
                                    }
                                }
                            } else {
                                // Short Trade (BUY_PE)
                                const isTargetHit = forwardCandle.low <= activeTrade.target;
                                const isSLHit = forwardCandle.high >= currentSL;

                                if (isSLHit && isTargetHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = currentSL;
                                    activeTrade.exitReason = isBreakevenActive ? 'BREAKEVEN_SL_HIT' : 'STOP_LOSS_HIT';
                                    activeTrade.outcome = isBreakevenActive ? 'BREAKEVEN' : 'LOSS';
                                    activeTrade.pnlPoints = isBreakevenActive ? 0 : -activeTrade.riskPoints;
                                    exitFound = true;
                                    break;
                                } else if (isTargetHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = activeTrade.target;
                                    activeTrade.exitReason = 'TARGET_HIT';
                                    activeTrade.outcome = 'WIN';
                                    activeTrade.pnlPoints = activeTrade.rewardPoints;
                                    exitFound = true;
                                    break;
                                } else if (isSLHit) {
                                    activeTrade.exitTime = forwardCandle.time;
                                    activeTrade.exitPrice = currentSL;
                                    activeTrade.exitReason = isBreakevenActive ? 'BREAKEVEN_SL_HIT' : 'STOP_LOSS_HIT';
                                    activeTrade.outcome = isBreakevenActive ? 'BREAKEVEN' : 'LOSS';
                                    activeTrade.pnlPoints = isBreakevenActive ? 0 : -activeTrade.riskPoints;
                                    exitFound = true;
                                    break;
                                }

                                // Breakeven Trail: If this candle reached >= 1R favorable move, update SL for future candles!
                                if (trailToBreakeven && !isBreakevenActive) {
                                    if (forwardCandle.low <= (activeTrade.entryPrice - activeTrade.riskPoints)) {
                                        isBreakevenActive = true;
                                        currentSL = activeTrade.entryPrice;
                                    }
                                }
                            }

                            // If not hit target or SL by 15:15 PM, square off at market close
                            if (isSquareOffTime && !exitFound) {
                                activeTrade.exitTime = forwardCandle.time;
                                activeTrade.exitPrice = forwardCandle.close;
                                activeTrade.exitReason = 'SQUARE_OFF (15:15 PM)';
                                activeTrade.pnlPoints = activeTrade.direction === 'BULLISH'
                                    ? Number((forwardCandle.close - activeTrade.entryPrice).toFixed(2))
                                    : Number((activeTrade.entryPrice - forwardCandle.close).toFixed(2));
                                activeTrade.outcome = activeTrade.pnlPoints > 0 ? 'WIN' : (activeTrade.pnlPoints < 0 ? 'LOSS' : 'BREAKEVEN');
                                exitFound = true;
                                break;
                            }
                        }

                        // If trade remained open until end of array, close on final candle
                        if (!exitFound && dayCandles.length > 0) {
                            const lastCandle = dayCandles[dayCandles.length - 1];
                            activeTrade.exitTime = lastCandle.time;
                            activeTrade.exitPrice = lastCandle.close;
                            activeTrade.exitReason = 'EOD_CLOSE';
                            activeTrade.pnlPoints = activeTrade.direction === 'BULLISH'
                                ? Number((lastCandle.close - activeTrade.entryPrice).toFixed(2))
                                : Number((activeTrade.entryPrice - lastCandle.close).toFixed(2));
                            activeTrade.outcome = activeTrade.pnlPoints > 0 ? 'WIN' : (activeTrade.pnlPoints < 0 ? 'LOSS' : 'BREAKEVEN');
                        }

                        // Calculate P&L in Rupees for 1 lot
                        activeTrade.pnlRupees = Number((activeTrade.pnlPoints * lotSize).toFixed(2));
                        trades.push(activeTrade);
                    }
                } catch (err) {
                    // Ignore transient candle parse errors
                }
            }
        }
    }

    // =========================================================================
    // COMPILE ANALYTICS & METRICS
    // =========================================================================
    const totalTrades = trades.length;
    const wins = trades.filter(t => t.outcome === 'WIN');
    const losses = trades.filter(t => t.outcome === 'LOSS');
    const breakevens = trades.filter(t => t.outcome === 'BREAKEVEN');

    const winCount = wins.length;
    const lossCount = losses.length;
    const winRate = totalTrades > 0 ? Number(((winCount / totalTrades) * 100).toFixed(2)) : 0;

    const grossProfitPoints = Number(wins.reduce((sum, t) => sum + t.pnlPoints, 0).toFixed(2));
    const grossLossPoints = Number(Math.abs(losses.reduce((sum, t) => sum + t.pnlPoints, 0)).toFixed(2));
    const netPoints = Number((grossProfitPoints - grossLossPoints).toFixed(2));
    const profitFactor = grossLossPoints > 0 ? Number((grossProfitPoints / grossLossPoints).toFixed(2)) : grossProfitPoints > 0 ? 99.9 : 0;
    const netPnLRupees = Number((netPoints * lotSize).toFixed(2));

    // Calculate Drawdown Curve
    let peakEquity = 0;
    let runningEquity = 0;
    let maxDrawdownPoints = 0;

    trades.forEach(t => {
        runningEquity += t.pnlPoints;
        if (runningEquity > peakEquity) {
            peakEquity = runningEquity;
        }
        const dd = peakEquity - runningEquity;
        if (dd > maxDrawdownPoints) {
            maxDrawdownPoints = dd;
        }
    });

    // =========================================================================
    // STRATEGY-BY-STRATEGY SCORECARD & RANKING
    // =========================================================================
    const strategyStats = {};
    STRATEGY_DEFINITIONS.forEach(s => {
        strategyStats[s.id] = {
            id: s.id,
            name: s.name,
            trades: 0,
            wins: 0,
            losses: 0,
            winRate: 0,
            grossProfit: 0,
            grossLoss: 0,
            netPoints: 0,
            profitFactor: 0
        };
    });

    trades.forEach(t => {
        const stat = strategyStats[t.strategyId];
        if (stat) {
            stat.trades++;
            if (t.outcome === 'WIN') {
                stat.wins++;
                stat.grossProfit += t.pnlPoints;
            } else if (t.outcome === 'LOSS') {
                stat.losses++;
                stat.grossLoss += Math.abs(t.pnlPoints);
            }
            stat.netPoints += t.pnlPoints;
        }
    });

    const strategyRanking = Object.values(strategyStats)
        .map(s => {
            s.netPoints = Number(s.netPoints.toFixed(2));
            s.grossProfit = Number(s.grossProfit.toFixed(2));
            s.grossLoss = Number(s.grossLoss.toFixed(2));
            s.winRate = s.trades > 0 ? Number(((s.wins / s.trades) * 100).toFixed(1)) : 0;
            s.profitFactor = s.grossLoss > 0 ? Number((s.grossProfit / s.grossLoss).toFixed(2)) : (s.grossProfit > 0 ? 99.9 : 0);
            return s;
        })
        .sort((a, b) => b.netPoints - a.netPoints); // Ranked by Net Points

    return {
        success: true,
        summary: {
            symbol,
            totalTradingDays: historicalDays.length,
            totalTrades,
            wins: winCount,
            losses: lossCount,
            breakevens: breakevens.length,
            winRatePercent: winRate,
            grossProfitPoints,
            grossLossPoints,
            netPoints,
            profitFactor,
            lotSize,
            netPnLRupees,
            maxDrawdownPoints: Number(maxDrawdownPoints.toFixed(2)),
            avgPointsPerTrade: totalTrades > 0 ? Number((netPoints / totalTrades).toFixed(2)) : 0
        },
        strategyRanking,
        trades
    };
}

module.exports = {
    runBacktest,
    STRATEGY_DEFINITIONS
};

