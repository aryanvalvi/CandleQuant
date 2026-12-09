const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const Trade = require('../models/Trade');
const RiskConfig = require('../models/RiskConfig');
const StrategyConfig = require('../models/StrategyConfig');
const angelService = require('../services/angelService');

const marketLevelsService = require('../services/marketLevelsService');
const { scanAllStrategies } = require('../strategies/masterEngine');
const { evaluateCPRBreakoutPattern } = require('../strategies/cprBreakoutPattern');
const { evaluateRCBOPattern } = require('../strategies/rcboPattern');
const { evaluateStarPattern } = require('../strategies/starPattern');
const { evaluateGCRPattern, evaluateRCRPattern } = require('../strategies/candleRetracementPattern');
const { evaluatePPTPattern } = require('../strategies/pptPattern');
const { evaluateODPattern } = require('../strategies/odPattern');
const { evaluateODRPattern } = require('../strategies/odrPattern');
const { evaluateVirginCPRReversal } = require('../strategies/virginCprPattern');
const { evaluateGapRejectionPattern } = require('../strategies/gapRejectionPattern');
const { evaluateGapFillBreakoutPattern } = require('../strategies/gapFillBreakoutPattern');
const { evaluateMWReversalPattern } = require('../strategies/mwReversalPattern');

class LiveTradingDaemon {
    constructor() {
        this.isRunning = false;
        this.intervalId = null;
        this.lastCandleScanMinute = -1;
        this.cachedQuotes = {};
        this.cachedOptionQuotes = {};
        this.lastQuoteTime = 0;
        this.lastOptionLtpPoll = 0;
        this.isGuarding = false;
        this.isScanning = false;
        this.lastPreCloseLogMinute = -1;
    }

    async start() {
        if (this.isRunning) return;
        this.isRunning = true;
        console.log(`\n======================================================================`);
        console.log(`🚀 CANDLEQUANT AUTONOMOUS TRADING DAEMON STARTED`);
        console.log(`   Continuous Real-Time Millisecond Tick Guardian & Multi-Strategy Scanner`);
        console.log(`   Started at: ${new Date().toLocaleTimeString('en-IN')}`);
        console.log(`======================================================================\n`);

        try {
            await angelService.ensureAuthenticated();
            await marketLevelsService.ensureAllIndicesLevelsForToday();
        } catch (e) {
            console.warn('[Daemon] Market levels initialization notice:', e.message);
        }

        // Run the tick & execution cycle every 2 seconds
        this.intervalId = setInterval(() => this.cycle(), 2000);
        console.log('[Daemon] Scheduled 5-minute candle scanner on upcoming candle close.');
    }

    async cycle() {
        try {
            const now = new Date();
            const hours = now.getHours();
            const minutes = now.getMinutes();

            // Check if market hours (09:15 to 15:30 IST)
            const isMarketHours = (hours === 9 && minutes >= 15) || (hours > 9 && hours < 15) || (hours === 15 && minutes <= 30);
            if (!isMarketHours) {
                // Outside market hours, sleep gently
                return;
            }

            // 1. Fetch live quotes for active indices
            await this.updateQuotes();

            // 2. Microsecond Risk Guardian: Monitor any open active trade
            await this.guardActivePosition();

            // 3. Continuous 5th-Minute Socket Scanner + Exact 5-Min Candle Close Scanner
            // Strictly forbid new trade entries after 03:00 PM IST (intraday risk boundary)
            const isNewEntryAllowed = (hours === 9 && minutes >= 15) || (hours > 9 && hours < 15);
            if (isNewEntryAllowed) {
                const isFifthMinute = (minutes % 5 === 4); // 5th minute of the 5m candle (e.g., :04, :09, :14, :19...)
                const isCandleClose = (minutes % 5 === 0 && this.lastCandleScanMinute !== minutes);

                if (isCandleClose) {
                    this.lastCandleScanMinute = minutes;
                    await this.scanCandlesForEntry({ quiet: false });
                } else if (isFifthMinute) {
                    const shouldLogThisMinute = this.lastPreCloseLogMinute !== minutes;
                    if (shouldLogThisMinute) this.lastPreCloseLogMinute = minutes;
                    await this.scanCandlesForEntry({ quiet: !shouldLogThisMinute });
                }
            }
        } catch (err) {
            console.error('[Daemon Error in cycle]:', err.message);
        }
    }

    /**
     * Called directly on every incoming WebSocket tick during the 5th minute of a 5m candle
     * so strategy checks & order execution happen continuously with zero timer delay.
     */
    async onLiveCandleTick() {
        if (this.isScanning || mongoose.connection.readyState !== 1) return;
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes();
        const isNewEntryAllowed = (hours === 9 && minutes >= 15) || (hours > 9 && hours < 15);
        if (!isNewEntryAllowed || minutes % 5 !== 4) return;

        const shouldLogThisMinute = this.lastPreCloseLogMinute !== minutes;
        if (shouldLogThisMinute) this.lastPreCloseLogMinute = minutes;
        await this.scanCandlesForEntry({ quiet: !shouldLogThisMinute });
    }

    async updateQuotes(force = false) {
        // Primary feed is 100% real-time WebSocket 2.0 (SmartStream).
        // Only trigger REST fallback if WebSocket has not received a tick in > 60 seconds.
        const now = Date.now();
        const hasWebSocketTicks = this.cachedQuotes['NIFTY'] && (now - (this.cachedQuotes['NIFTY'].timestamp || 0) < 60000);
        if (!force && hasWebSocketTicks) return;

        if (!force && (now - this.lastQuoteTime < 30000)) return;
        this.lastQuoteTime = now;

        try {
            const n = await angelService.getLiveQuote('NIFTY').catch(() => null);
            if (n) this.cachedQuotes['NIFTY'] = n;

            const b = await angelService.getLiveQuote('BANKNIFTY').catch(() => null);
            if (b) this.cachedQuotes['BANKNIFTY'] = b;

            const f = await angelService.getLiveQuote('FINNIFTY').catch(() => null);
            if (f) this.cachedQuotes['FINNIFTY'] = f;
        } catch (e) {}
    }

    /**
     * Microsecond Risk Guardian:
     * Checks Target, Stop Loss, and Trailing Stops on every tick for open position.
     */
    async guardActivePosition() {
        if (this.isGuarding || mongoose.connection.readyState !== 1) return;
        this.isGuarding = true;
        try {
            const activeTrade = await Trade.findOne({ status: 'Open (Live)' });
            if (!activeTrade) return;

            const indexName = activeTrade.index || 'NIFTY';
            const entryPrice = activeTrade.entryPrice;
            const stopLoss = activeTrade.stopLoss;
            const target = activeTrade.target;
            const qty = activeTrade.qty || 65;

            let ltp = null;

            // 1. Prefer REAL Option LTP from NFO WebSocket 2.0 stream or direct REST getOptionLtp
            if (activeTrade.symboltoken) {
                const tokenStr = String(activeTrade.symboltoken).trim();
                try {
                    const angelWS = require('../services/angelWebSocketService');
                    angelWS.subscribeOption(tokenStr);
                } catch (e) {}

                const wsOpt = this.cachedOptionQuotes[tokenStr];
                if (wsOpt && (Date.now() - wsOpt.timestamp < 10000)) {
                    ltp = wsOpt.ltp;
                } else if (activeTrade.tradingsymbol && (Date.now() - this.lastOptionLtpPoll >= 3000)) {
                    this.lastOptionLtpPoll = Date.now();
                    const restOptLtp = await angelService.getOptionLtp(activeTrade.tradingsymbol, tokenStr);
                    if (restOptLtp && restOptLtp > 0) {
                        ltp = restOptLtp;
                        this.cachedOptionQuotes[tokenStr] = { ltp: restOptLtp, timestamp: Date.now() };
                    }
                }
            }

            // 2. Fallback to spot-delta estimate ONLY if no real option token/tick is available yet
            if (ltp === null) {
                if (activeTrade.executionMode === 'LIVE') {
                    // Never trigger a fake spot-delta SL/Target on a REAL LIVE order when option LTP isn't received yet
                    return;
                }
                const quote = this.cachedQuotes[indexName];
                if (!quote || !quote.spot) return;
                const currentSpot = quote.spot;
                const entrySpot = activeTrade.entrySpot || (currentSpot - 18.9);
                const delta = indexName === 'BANKNIFTY' ? 0.52 : 0.55;
                const isPE = activeTrade.position === 'BUY_PE' || activeTrade.position === 'SELL_CE';
                const spotDelta = isPE ? (entrySpot - currentSpot) : (currentSpot - entrySpot);
                ltp = Number((activeTrade.entryPrice + (spotDelta * delta)).toFixed(2));
                if (ltp < 1.0) ltp = 1.0;
            }

            // Proportional Trailing Stop Logic (works for both ₹17 OTM and ₹200 ATM)
            let trailingEma = activeTrade.trailingEma || stopLoss;
            const trailTrigger1 = Number((entryPrice * 1.25).toFixed(2)); // +25% gain -> lock breakeven
            const trailTrigger2 = Number((entryPrice * 1.45).toFixed(2)); // +45% gain -> lock +20% profit
            const lockProfit20 = Number((entryPrice * 1.20).toFixed(2));

            if (ltp >= trailTrigger2 && trailingEma < lockProfit20) {
                trailingEma = lockProfit20;
            } else if (ltp >= trailTrigger1 && trailingEma < entryPrice) {
                trailingEma = entryPrice;
            }

            let newStatus = activeTrade.status;
            let exitPrice = null;
            let exitReason = null;

            // Only evaluate auto Target / SL / Trailing exits if autoExitEnabled is true
            if (activeTrade.autoExitEnabled !== false) {
                // 1. Target Hit
                if (ltp >= target) {
                    newStatus = 'Target Hit';
                    exitPrice = target;
                    exitReason = `🎯 Target reached at ₹${ltp.toFixed(2)}`;
                }
                // 2. Stop Loss Hit
                else if (ltp <= stopLoss) {
                    newStatus = 'SL Hit';
                    exitPrice = stopLoss;
                    exitReason = `🛑 Stop loss hit at ₹${ltp.toFixed(2)}`;
                }
                // 3. Trailing Stop Hit
                else if (ltp <= trailingEma && trailingEma > stopLoss) {
                    newStatus = 'Trailed Exit';
                    exitPrice = trailingEma;
                    exitReason = `🔄 Trailing Stop triggered at ₹${ltp.toFixed(2)}`;
                }
            }

            const effectivePrice = exitPrice !== null ? exitPrice : ltp;
            const grossPnl = Number(((effectivePrice - entryPrice) * qty).toFixed(2));
            const charges = 45.00;
            const netPnl = Number((grossPnl - charges).toFixed(2));

            activeTrade.ltp = effectivePrice;
            activeTrade.grossPnl = grossPnl;
            activeTrade.netPnl = netPnl;
            activeTrade.trailingEma = trailingEma;

            if (newStatus !== activeTrade.status) {
                // If this is a REAL LIVE trade on Angel One, dispatch real SELL exit order!
                if (activeTrade.executionMode === 'LIVE' && activeTrade.tradingsymbol && activeTrade.symboltoken) {
                    const exitOrderRes = await angelService.placeOrder({
                        tradingsymbol: activeTrade.tradingsymbol,
                        symboltoken: activeTrade.symboltoken,
                        transactiontype: 'SELL',
                        quantity: activeTrade.qty,
                        ordertype: 'MARKET',
                        producttype: activeTrade.productType || 'INTRADAY'
                    });
                    if (exitOrderRes.success) {
                        activeTrade.exitOrderId = exitOrderRes.orderId;
                    } else {
                        console.error(`🚨 [DAEMON LIVE EXIT FAILED] Trade ${activeTrade.tradeId}: ${exitOrderRes.message}`);
                    }
                    try {
                        const angelWS = require('../services/angelWebSocketService');
                        angelWS.unsubscribeOption(activeTrade.symboltoken);
                    } catch (e) {}
                }

                activeTrade.status = newStatus;
                activeTrade.exitPrice = effectivePrice;
                activeTrade.exitTime = new Date();
                await activeTrade.save();

                // Update RiskConfig account balance & consecutive loss streak
                const riskConfig = await RiskConfig.findOne();
                if (riskConfig) {
                    const allClosedTrades = await Trade.find({ status: { $ne: 'Open (Live)' } }).lean();
                    const totalCumPnl = allClosedTrades.reduce((sum, t) => sum + (t.netPnl || 0), 0);
                    riskConfig.accountEquity = Number(((riskConfig.baseCapital || 10000) + totalCumPnl).toFixed(2));
                    if (riskConfig.accountEquity > (riskConfig.peakEquity || 0)) {
                        riskConfig.peakEquity = riskConfig.accountEquity;
                    }
                    if (netPnl < 0) {
                        riskConfig.consecutiveLossStreak = (riskConfig.consecutiveLossStreak || 0) + 1;
                        if (riskConfig.consecutiveLossStreak >= (riskConfig.maxDailyLossStreak || 2)) {
                            riskConfig.dailyKillSwitchActive = true;
                            console.log(`🚨 [Kill Switch] Triggered after ${riskConfig.consecutiveLossStreak} consecutive losses.`);
                        }
                    } else {
                        riskConfig.consecutiveLossStreak = 0; // Reset streak on win
                    }
                    await riskConfig.save();
                }

                console.log(`\n⚡ [DAEMON EVENT] Trade #${activeTrade.tradeId} Closed: ${newStatus} (${exitReason}) | Net: ₹${netPnl}`);
            } else {
                // Save updated LTP and floating P&L to database so dashboard stays live
                await activeTrade.save();
            }
        } finally {
            this.isGuarding = false;
        }
    }

    /**
     * Scans for new trade entry continuously in the 4th-5th minute & at 5-minute candle closes
     */
    async scanCandlesForEntry({ quiet = false } = {}) {
        if (this.isScanning) return;
        this.isScanning = true;
        try {
            return await this._scanCandlesForEntryInternal({ quiet });
        } finally {
            this.isScanning = false;
        }
    }

    async _scanCandlesForEntryInternal({ quiet = false } = {}) {
        const stratConfig = (await StrategyConfig.findOne().lean()) || (await StrategyConfig.getOrCreateDefault());
        if (stratConfig.autoTradingEnabled === false) {
            if (!quiet) console.log('[Daemon] Auto-trading paused by user in Strategy Matrix.');
            return;
        }

        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const riskConfig = await RiskConfig.findOne();
        if (riskConfig) {
            // Auto-reset daily kill switch and consecutive losses if it was tripped on a previous day
            const lastUpdatedDateStr = riskConfig.updatedAt ? new Date(riskConfig.updatedAt).toISOString().slice(0, 10) : '';
            if (lastUpdatedDateStr && lastUpdatedDateStr !== todayStr && riskConfig.dailyKillSwitchActive) {
                console.log(`[Daemon] 🌅 New trading day (${todayStr}). Automatically resetting yesterday's daily kill switch and loss streak.`);
                riskConfig.dailyKillSwitchActive = false;
                riskConfig.consecutiveLossStreak = 0;
                await riskConfig.save();
            }

            if (riskConfig.dailyKillSwitchActive) {
                console.log('[Daemon] Trading halted: Daily Kill Switch is active.');
                return;
            }
        }

        // Check if existing trade is already open
        const existingOpen = await Trade.findOne({ status: 'Open (Live)' });
        if (existingOpen) return;

        // Check today's trades limit
        const todayTrades = await Trade.find({ dateStr: todayStr });
        const maxTrades = riskConfig?.maxDailyTrades ?? 5;
        if (todayTrades.length >= maxTrades) {
            return; // Daily trade quota reached
        }

        // Check consecutive loss streak
        const maxStreak = riskConfig?.maxDailyLossStreak ?? 2;
        if ((riskConfig?.consecutiveLossStreak || 0) >= maxStreak) {
            return;
        }

        // Active indices
        const indicesToScan = [];
        if (stratConfig.indices?.NIFTY !== false) indicesToScan.push({ symbol: 'NIFTY', step: 50, lotSize: 25 });
        if (stratConfig.indices?.BANKNIFTY !== false) indicesToScan.push({ symbol: 'BANKNIFTY', step: 100, lotSize: 15 });
        if (stratConfig.indices?.FINNIFTY !== false) indicesToScan.push({ symbol: 'FINNIFTY', step: 50, lotSize: 25 });

        // User's active enabled strategies
        const userStrategies = stratConfig.strategies || {};
        const isStrategyEnabled = (stratId) => {
            if (userStrategies[stratId] === false) return false;
            if (stratId === 'VCPR' && (userStrategies.VIRGIN_CPR === false || userStrategies.VCPR === false)) return false;
            if (stratId === 'VIRGIN_CPR' && (userStrategies.VCPR === false || userStrategies.VIRGIN_CPR === false)) return false;
            if (stratId === 'GAP_FILL_BO' && (userStrategies.GAP_FILL === false || userStrategies.GAP_FILL_BO === false)) return false;
            if (stratId === 'GAP_FILL' && (userStrategies.GAP_FILL_BO === false || userStrategies.GAP_FILL === false)) return false;

            if (userStrategies[stratId] === true) return true;
            if (stratId === 'VCPR' && (userStrategies.VIRGIN_CPR === true || userStrategies.VCPR === true)) return true;
            if (stratId === 'GAP_FILL_BO' && (userStrategies.GAP_FILL === true || userStrategies.GAP_FILL_BO === true)) return true;

            return userStrategies[stratId] !== false;
        };

        const enabledCodes = Object.keys(userStrategies).filter(k => isStrategyEnabled(k));
        if (!quiet) {
            console.log(`\n[Daemon Scanner] 🔍 Scanning 5m live candle (4th-5th min / close) for ${indicesToScan.map(i => i.symbol).join(', ')} at ${now.toLocaleTimeString('en-IN')}`);
            console.log(`[Daemon Scanner] 📋 User-Allowed Strategies (${enabledCodes.length}): [${enabledCodes.join(', ')}]`);
        }

        // Evaluates strategies that are toggled ON using stored database Key Levels and WebSocket-built 5m candles
        const intradayCandleStore = require('../services/intradayCandleStore');
        for (let i = 0; i < indicesToScan.length; i++) {
            const idx = indicesToScan[i];
            try {
                // 1. Retrieve pre-calculated & stored Key Levels from MongoDB for today
                const storedLevels = await marketLevelsService.getLevels(idx.symbol, todayStr);
                if (!storedLevels || !storedLevels.yesterdayOHLC) {
                    console.log(`[Daemon Scanner] ⚠️ No stored market levels found for ${idx.symbol}`);
                    continue;
                }

                // 2. Read real-time 5-minute candles from WebSocket-fed CandleStore (ZERO 5m REST polling!)
                const intradayCandles = await intradayCandleStore.getCandles(idx.symbol);
                if (!intradayCandles || intradayCandles.length < 3) {
                    if (!quiet) {
                        console.log(`[Daemon Scanner] ⚠️ ${idx.symbol}: Insufficient candles (${intradayCandles?.length || 0})`);
                    }
                    continue;
                }

                const quote = this.cachedQuotes[idx.symbol];
                const currentSpot = quote?.spot || intradayCandles[intradayCandles.length - 1].close;

                // 3. Run all 14 mathematical strategies via Master Engine
                const scanResult = scanAllStrategies({
                    candles: intradayCandles,
                    dailyOHLC: storedLevels.yesterdayOHLC,
                    weeklyOHLC: storedLevels.weeklyPivots,
                    config: { symbol: idx.symbol, minRiskReward: 2.0, slBuffer: 10 }
                });

                if (!scanResult || !scanResult.activeSignals || scanResult.activeSignals.length === 0) {
                    if (!quiet) {
                        console.log(`[Daemon Scanner] ✅ ${idx.symbol}: ${intradayCandles.length} candles scanned — no active signals at spot ${currentSpot}.`);
                    }
                    continue; // Zero mathematical setups confirmed
                }

                // Filter by strategies enabled by user in Strategy Matrix / Settings
                const validSignals = scanResult.activeSignals.filter(s => {
                    const enabled = isStrategyEnabled(s.strategyId);
                    if (!enabled) {
                        console.log(`[Daemon Filter] ⏭️ ${idx.symbol} ${s.strategyId} skipped (Disabled in user settings).`);
                        return false;
                    }
                    return true;
                });
                if (validSignals.length === 0) continue;

                // 4. Strict Overhead Headroom & Barrier Check
                // A BUY_CE MUST NOT be placed directly against a major overhead resistance wall (like R1, R2, PDH within 12 pts)
                // A BUY_PE MUST NOT be placed directly against an underlying major support floor (like S1, S2, PDL within 12 pts)
                const minClearanceBuffer = idx.symbol === 'BANKNIFTY' ? 35 : 12;
                const filteredSignalsWithHeadroom = validSignals.filter(signal => {
                    const isCE = signal.action === 'BUY_CE';

                    if (isCE) {
                        const majorResistances = (storedLevels.allLevels || [])
                            .filter(l => (l.category === 'PIVOT_R' || l.category === 'PDH') && l.price > currentSpot)
                            .map(l => l.price);
                        if (majorResistances.length > 0) {
                            const nearestR = Math.min(...majorResistances);
                            const distanceToR = nearestR - currentSpot;
                            if (distanceToR < minClearanceBuffer) {
                                console.log(`[Daemon Filter] ${idx.symbol} BUY_CE rejected: Spot is directly at major resistance wall ${nearestR} (${distanceToR.toFixed(1)} pts away < ${minClearanceBuffer} pts buffer)`);
                                return false; // Insufficient clearance, do not buy right into resistance wall!
                            }
                        }
                    } else {
                        const majorSupports = (storedLevels.allLevels || [])
                            .filter(l => (l.category === 'PIVOT_S' || l.category === 'PDL') && l.price < currentSpot)
                            .map(l => l.price);
                        if (majorSupports.length > 0) {
                            const nearestS = Math.max(...majorSupports);
                            const distanceToS = currentSpot - nearestS;
                            if (distanceToS < minClearanceBuffer) {
                                console.log(`[Daemon Filter] ${idx.symbol} BUY_PE rejected: Spot is directly at major support floor ${nearestS} (${distanceToS.toFixed(1)} pts away < ${minClearanceBuffer} pts buffer)`);
                                return false; // Insufficient clearance, do not sell right into support floor!
                            }
                        }
                    }
                    return true;
                });

                if (filteredSignalsWithHeadroom.length === 0) continue;

                // Sort remaining signals by highest risk-to-reward ratio
                const bestSignal = filteredSignalsWithHeadroom.sort((a, b) => (b.riskRewardRatio || 0) - (a.riskRewardRatio || 0))[0];

                // Strict Rule: Each strategy can only trigger ONCE per day in live trading
                const alreadyTookStrategyToday = todayTrades.some(t => t.strategy === bestSignal.strategyId || t.strategy === bestSignal.strategyName);
                if (alreadyTookStrategyToday) {
                    console.log(`[Daemon Filter] ${idx.symbol} ${bestSignal.strategyId} skipped: Strategy already executed today. (Strictly max 1 trade/day per strategy).`);
                    continue;
                }

                const position = bestSignal.action === 'BUY_PE' ? 'BUY_PE' : 'BUY_CE';
                const optionType = position === 'BUY_CE' ? 'CE' : 'PE';
                const atmStrike = Math.round(currentSpot / idx.step) * idx.step;

                const isLiveRealMode = riskConfig && riskConfig.paperTradingMode === false && riskConfig.liveRealTradingArmed === true;

                let contract = null;
                let realOptionLtp = null;
                let brokerOrderId = null;

                if (isLiveRealMode) {
                    const rms = await angelService.getRMSFunds();
                    const availableCash = rms?.availableCash ?? 0;

                    // Automatically pick ATM if affordable, otherwise closest OTM strike within availableCash
                    contract = await angelService.findAffordableOptionContract(idx.symbol, currentSpot, optionType, availableCash).catch(() => null);
                    realOptionLtp = contract?.ltp || null;

                    if (!contract || !realOptionLtp) {
                        console.log(`[Daemon LIVE] ❌ No affordable ${idx.symbol} ${optionType} strike (ATM or OTM) found within available cash ₹${availableCash}.`);
                        continue;
                    }

                    const requiredMargin = Number((realOptionLtp * contract.lotsize).toFixed(2));
                    console.log(`[Daemon LIVE] 🎯 Selected ${contract.isOTM ? 'OTM' : 'ATM'} Strike ${contract.tradingsymbol} (${contract.lotsize} qty @ ₹${realOptionLtp} = ₹${requiredMargin} <= ₹${availableCash})`);

                    const orderRes = await angelService.placeOrder({
                        tradingsymbol: contract.tradingsymbol,
                        symboltoken: contract.symboltoken,
                        transactiontype: 'BUY',
                        quantity: contract.lotsize,
                        ordertype: 'MARKET',
                        producttype: 'INTRADAY'
                    });

                    if (!orderRes.success) {
                        console.log(`[Daemon LIVE] ❌ Angel One order rejected for ${contract.tradingsymbol}: ${orderRes.message}`);
                        continue;
                    }

                    brokerOrderId = orderRes.orderId;
                } else {
                    contract = await angelService.findOptionContract(idx.symbol, atmStrike, optionType).catch(() => null);
                    realOptionLtp = contract
                        ? await angelService.getOptionLtp(contract.tradingsymbol, contract.symboltoken)
                        : null;
                }

                const finalStrike = contract?.strike || atmStrike;
                const strikeStr = `${finalStrike} ${optionType}`;
                const actualLotSize = contract?.lotsize || idx.lotSize;
                const entryEstimate = realOptionLtp || (idx.symbol === 'BANKNIFTY' ? 240.0 : idx.symbol === 'FINNIFTY' ? 110.0 : 145.0);

                // Adaptive SL / Target percentages: low-premium OTM options need wider % breathing room
                let slMult = 0.88;     // -12% for standard ATM (>= ₹80)
                let targetMult = 1.25; // +25% for standard ATM
                if (entryEstimate < 40) {
                    slMult = 0.72;     // -28% SL for cheap OTM (< ₹40)
                    targetMult = 1.60; // +60% Target (R:R 2.14:1)
                } else if (entryEstimate < 80) {
                    slMult = 0.82;     // -18% SL for mid-OTM (₹40–₹79)
                    targetMult = 1.40; // +40% Target (R:R 2.22:1)
                }

                const slEstimate = Number((entryEstimate * slMult).toFixed(2));
                const targetEstimate = Number((entryEstimate * targetMult).toFixed(2));

                if (contract?.symboltoken) {
                    try {
                        const angelWS = require('../services/angelWebSocketService');
                        angelWS.subscribeOption(contract.symboltoken);
                    } catch (e) {}
                }

                const totalTradesCount = await Trade.countDocuments();
                const nextTradeId = `#${String(totalTradesCount + 1).padStart(3, '0')}`;

                await Trade.create({
                    tradeId: nextTradeId,
                    strategy: bestSignal.strategyId,
                    index: idx.symbol,
                    position,
                    strike: strikeStr,
                    lots: 1,
                    qty: actualLotSize,
                    entryPrice: entryEstimate,
                    stopLoss: slEstimate,
                    target: targetEstimate,
                    ltp: entryEstimate,
                    entrySpot: currentSpot,
                    trailingEma: slEstimate,
                    status: 'Open (Live)',
                    netPnl: 0,
                    grossPnl: 0,
                    charges: 45,
                    rationale: `${bestSignal.strategyName}. Mathematical entry with R:R ${bestSignal.riskRewardRatio}:1.`,
                    executionMode: isLiveRealMode ? 'LIVE' : 'PAPER',
                    productType: 'INTRADAY',
                    tradingsymbol: contract?.tradingsymbol,
                    symboltoken: contract?.symboltoken,
                    brokerOrderId,
                    dateStr: todayStr,
                    executionTime: new Date(),
                });

                console.log(`\n🎉 [DAEMON ${isLiveRealMode ? 'REAL LIVE' : 'PAPER'} AUTO-TRADE] Placed Trade ${nextTradeId}: ${contract?.tradingsymbol || `${idx.symbol} ${strikeStr}`} (${actualLotSize} qty @ ₹${entryEstimate}) via ${bestSignal.strategyName}${brokerOrderId ? ` | OrderID: ${brokerOrderId}` : ''}`);
                break;
            } catch (e) {
                console.error(`[Daemon] Error evaluating setup on ${idx.symbol}:`, e.message);
            }
        }
    }

    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        this.isRunning = false;
        console.log('[Daemon] Stopped.');
    }
}

const daemon = new LiveTradingDaemon();

// Auto-start if invoked directly
if (require.main === module) {
    mongoose.connect(process.env.MONGODB_URI).then(() => {
        daemon.start();
    });
}

module.exports = daemon;

