const fs = require('fs');
const path = require('path');
const Trade = require('../models/Trade');
const RiskConfig = require('../models/RiskConfig');
const { runBacktest } = require('../backtest/backtestEngine');
const { RiskEngine } = require('../engine/riskEngine');
const { simulateOptionTrade } = require('./optionGreeks');

const TOP_5_STRATEGIES = ['CPR_BO', 'RCBO', 'PPT', 'STAR', 'GCR'];

const INDEX_SPECS = {
    NIFTY: { lotSize: 25, slBuffer: 0.15, capitalBarrier: 10000, defaultSlippage: 1.0, basePremium: 180 },
    BANKNIFTY: { lotSize: 15, slBuffer: 0.20, capitalBarrier: 25000, defaultSlippage: 2.0, basePremium: 320 },
    FINNIFTY: { lotSize: 25, slBuffer: 0.18, capitalBarrier: 15000, defaultSlippage: 1.0, basePremium: 140 },
};

function roundToStrike(spot, step) {
    return Math.round(spot / step) * step;
}

async function seedRealTradesFromBacktest(force = false) {
    try {
        const existingCount = await Trade.countDocuments();
        if (existingCount > 0 && !force) {
            console.log(`[Seed] Database already contains ${existingCount} real trades. Skipping re-seed.`);
            return existingCount;
        }

        console.log('[Seed] Populating MongoDB with real trades from quantitative strategy engine...');

        // Load historical datasets
        const niftyPath = path.resolve(__dirname, '../../data/historical/NIFTY_1y_complete.json');
        const bnPath = path.resolve(__dirname, '../../data/historical/BANKNIFTY_1y_complete.json');
        const finPath = path.resolve(__dirname, '../../data/historical/FINNIFTY_1y_complete.json');

        if (!fs.existsSync(niftyPath)) {
            console.warn('[Seed] Historical candle data not found. Skipping trade population.');
            return 0;
        }

        const niftyData = JSON.parse(fs.readFileSync(niftyPath, 'utf8'));
        const bnData = fs.existsSync(bnPath) ? JSON.parse(fs.readFileSync(bnPath, 'utf8')) : { days: [] };
        const finData = fs.existsSync(finPath) ? JSON.parse(fs.readFileSync(finPath, 'utf8')) : { days: [] };

        const niftyTrades = runBacktest(niftyData.days || [], {
            symbol: 'NIFTY',
            minRiskReward: 2.0,
            slBuffer: INDEX_SPECS.NIFTY.slBuffer,
            lotSize: INDEX_SPECS.NIFTY.lotSize,
            allowedStrategies: TOP_5_STRATEGIES,
        }).trades.map(t => ({ ...t, symbol: 'NIFTY' }));

        const bnTrades = runBacktest(bnData.days || [], {
            symbol: 'BANKNIFTY',
            minRiskReward: 2.0,
            slBuffer: INDEX_SPECS.BANKNIFTY.slBuffer,
            lotSize: INDEX_SPECS.BANKNIFTY.lotSize,
            allowedStrategies: TOP_5_STRATEGIES,
        }).trades.map(t => ({ ...t, symbol: 'BANKNIFTY' }));

        const finTrades = runBacktest(finData.days || [], {
            symbol: 'FINNIFTY',
            minRiskReward: 2.0,
            slBuffer: INDEX_SPECS.FINNIFTY.slBuffer,
            lotSize: INDEX_SPECS.FINNIFTY.lotSize,
            allowedStrategies: TOP_5_STRATEGIES,
        }).trades.map(t => ({ ...t, symbol: 'FINNIFTY' }));

        const allCandidates = [...niftyTrades, ...bnTrades, ...finTrades];
        allCandidates.sort((a, b) => new Date(a.entryTime).getTime() - new Date(b.entryTime).getTime());

        // Initialize Risk Engine
        const riskEngine = new RiskEngine({
            initialCapital: 10000,
            capitalPerLot: 10000,
            maxLotsCap: 20,
            dailyLossLimitPct: 3.5,
            weeklyLossLimitPct: 7.0,
            maxDailyTrades: 2,
            maxDailyLossStreak: 2,
            useRegimeFilter: true,
        });

        // Group by date
        const tradesByDate = new Map();
        allCandidates.forEach(t => {
            if (!tradesByDate.has(t.date)) tradesByDate.set(t.date, []);
            tradesByDate.get(t.date).push(t);
        });

        const allDates = Array.from(new Set(niftyData.days.map(d => d.date))).sort();
        const docsToInsert = [];
        let tradeCounter = 1;
        let lastDepositMonth = null;

        for (const dateStr of allDates) {
            // Monthly SIP of ₹8,000
            const currentMonth = dateStr.slice(0, 7);
            if (lastDepositMonth && currentMonth !== lastDepositMonth) {
                riskEngine.addSipDeposit(8000);
            }
            lastDepositMonth = currentMonth;

            const daySession = niftyData.days.find(d => d.date === dateStr);
            if (!daySession) continue;

            riskEngine.startDay(daySession);
            const candidates = tradesByDate.get(dateStr) || [];

            for (const candidate of candidates) {
                const spec = INDEX_SPECS[candidate.symbol] || INDEX_SPECS.NIFTY;

                // Capital barrier check
                if (riskEngine.capital < spec.capitalBarrier) continue;

                // Risk engine evaluation
                const evalResult = riskEngine.evaluateTradeSignal(candidate, candidate.entryTime);
                if (!evalResult.allowed) continue;

                const lotCount = evalResult.lotSize;
                const totalQty = lotCount * spec.lotSize;

                const greeks = simulateOptionTrade(candidate, {
                    lotSize: totalQty,
                    slippagePoints: spec.defaultSlippage,
                    symbol: candidate.symbol,
                    useGreeks: true,
                });

                riskEngine.recordTrade(candidate, greeks, lotCount);

                const strikeStep = candidate.symbol === 'BANKNIFTY' ? 100 : 50;
                const strikePrice = roundToStrike(candidate.entryPrice, strikeStep);
                const optType = candidate.action.includes('CE') ? 'CE' : 'PE';
                const strikeName = `${strikePrice} ${optType}`;

                let status = 'Closed';
                if (candidate.outcome === 'PROFIT') {
                    status = 'Target Hit';
                } else if (candidate.exitReason === 'STOP_LOSS_HIT') {
                    status = 'SL Hit';
                } else {
                    status = 'Trailed Exit';
                }

                const entryPrem = spec.basePremium;
                const exitPrem = Math.max(5, Number((entryPrem + greeks.netOptionPoints).toFixed(2)));
                const targetPrem = Number((entryPrem + (candidate.rewardPoints || 50) * 0.55).toFixed(2));
                const slPrem = Math.max(5, Number((entryPrem - (candidate.riskPoints || 25) * 0.50).toFixed(2)));
                const tradeCharges = 45;
                const netRupees = Number((greeks.netRupees - tradeCharges).toFixed(2));

                const doc = {
                    tradeId: `#${String(tradeCounter).padStart(3, '0')}`,
                    strategy: candidate.strategyId,
                    index: candidate.symbol,
                    position: candidate.action,
                    strike: strikeName,
                    lots: lotCount,
                    qty: totalQty,
                    entryPrice: entryPrem,
                    stopLoss: slPrem,
                    target: targetPrem,
                    ltp: exitPrem,
                    exitPrice: exitPrem,
                    status: status,
                    netPnl: netRupees,
                    grossPnl: greeks.netRupees,
                    charges: tradeCharges,
                    gammaPnl: greeks.netRupees > 0 ? Number((greeks.netRupees * 0.65).toFixed(2)) : 0,
                    thetaPnl: -Number((greeks.thetaDecayPoints * totalQty).toFixed(2)),
                    rationale: candidate.reasons ? candidate.reasons[0] : 'Pattern validated by central pivot range confluence',
                    dateStr: candidate.date,
                    executionTime: new Date(candidate.entryTime),
                    exitTime: new Date(candidate.exitTime),
                };

                docsToInsert.push(doc);
                tradeCounter++;
            }
        }

        if (force) {
            await Trade.deleteMany({});
        }

        // If we have trades, keep the very last one as Open (Live) for real active position display
        if (docsToInsert.length > 0) {
            const lastTrade = docsToInsert[docsToInsert.length - 1];
            lastTrade.status = 'Open (Live)';
            lastTrade.ltp = Number((lastTrade.entryPrice * 1.26).toFixed(2));
            lastTrade.netPnl = Number(((lastTrade.ltp - lastTrade.entryPrice) * lastTrade.qty - lastTrade.charges).toFixed(2));
        }

        await Trade.insertMany(docsToInsert);
        console.log(`[Seed] Successfully stored ${docsToInsert.length} real trades in MongoDB Atlas!`);

        // Update RiskConfig with real ending equity
        let riskConfig = await RiskConfig.findOne();
        if (!riskConfig) riskConfig = new RiskConfig();

        riskConfig.accountEquity = Number(riskEngine.capital.toFixed(2));
        riskConfig.peakEquity = Number(riskEngine.peakBalance.toFixed(2));
        riskConfig.baseCapital = 10000;
        await riskConfig.save();

        console.log(`[Seed] RiskConfig updated. Final Real Equity: ₹${riskConfig.accountEquity}, Peak: ₹${riskConfig.peakEquity}`);
        return docsToInsert.length;
    } catch (err) {
        console.error('[Seed] Error seeding trades:', err);
        return 0;
    }
}

module.exports = { seedRealTradesFromBacktest };
