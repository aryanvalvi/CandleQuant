/**
 * Production 1-Year NIFTY Compounding & SIP Simulation
 * Powered by CandleQuant Institutional Risk Engine
 * 
 * Top 5 Elite Strategies: GCR, CPR_BO, RCR, STAR, PPT
 * Risk Controls: Dynamic Lot Sizing (Max 20 Lots), Daily/Weekly Kill Switches, Market Regime Filter
 */

const fs = require('fs');
const path = require('path');
const { runBacktest } = require('../src/backtest/backtestEngine');
const { simulateOptionTrade } = require('../src/utils/optionGreeks');
const { RiskEngine } = require('../src/engine/riskEngine');

const INITIAL_CAPITAL = 10000;
const MONTHLY_SIP = 5000;
const NIFTY_BASE_LOT_SIZE = 25;
const TOP_5_STRATEGIES = ['GCR', 'CPR_BO', 'RCR', 'STAR', 'PPT'];

const dataPath = path.resolve(__dirname, '../data/historical/NIFTY_1y_complete.json');
if (!fs.existsSync(dataPath)) {
    console.error('Data file not found at:', dataPath);
    process.exit(1);
}

const rawData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
const sessions = rawData.days || [];

console.log('========================================================================================================');
console.log('       CANDLEQUANT: 1-YEAR NIFTY COMPOUNDING & SIP REPORT (TOP 5 ELITE STRATEGIES)                      ');
console.log(`Initial Capital: ₹${INITIAL_CAPITAL.toLocaleString('en-IN')} | Monthly SIP: +₹${MONTHLY_SIP.toLocaleString('en-IN')} | Sizing: 1 Lot / ₹10k (Cap: 20)`);
console.log(`Historical Period: ${rawData.startDate} to ${rawData.endDate} (${sessions.length} Sessions)`);
console.log(`Active Strategies: ${TOP_5_STRATEGIES.join(', ')}`);
console.log('========================================================================================================\n');

// 1. Generate backtest candidate trade signals
const backtestResult = runBacktest(sessions, {
    symbol: 'NIFTY',
    minRiskReward: 2.0,
    slBuffer: 10,
    lotSize: NIFTY_BASE_LOT_SIZE,
    allowedStrategies: TOP_5_STRATEGIES,
    trailToBreakeven: false,
    staleExitMinutes: 0
});

const candidateTradesByDate = new Map();
backtestResult.trades.forEach(t => {
    if (!candidateTradesByDate.has(t.date)) candidateTradesByDate.set(t.date, []);
    candidateTradesByDate.get(t.date).push(t);
});

// 2. Initialize Risk Engine
const riskEngine = new RiskEngine({
    initialCapital: INITIAL_CAPITAL,
    capitalPerLot: 10000,
    maxLotsCap: 20,
    dailyLossLimitPct: 3.5,
    weeklyLossLimitPct: 7.0,
    maxDailyTrades: 2,
    useRegimeFilter: true
});

let totalDeposited = INITIAL_CAPITAL;
const monthlyStats = new Map();
let currentMonthKey = '';

let totalThetaPaid = 0;
let totalGammaBoost = 0;
let totalWins = 0;
let totalLosses = 0;
let totalTrades = 0;

sessions.forEach(session => {
    const dateStr = session.date;
    const monthKey = dateStr.substring(0, 7);

    // Monthly SIP injection
    if (monthKey !== currentMonthKey) {
        if (currentMonthKey !== '') {
            riskEngine.addSipDeposit(MONTHLY_SIP);
            totalDeposited += MONTHLY_SIP;
        }
        currentMonthKey = monthKey;

        if (!monthlyStats.has(monthKey)) {
            monthlyStats.set(monthKey, {
                month: monthKey,
                sessions: 0,
                sipAdded: monthKey === sessions[0].date.substring(0, 7) ? 0 : MONTHLY_SIP,
                trades: 0,
                wins: 0,
                losses: 0,
                pnl: 0,
                theta: 0,
                gamma: 0,
                maxLots: 1,
                endingBal: 0
            });
        }
    }

    const mStat = monthlyStats.get(monthKey);
    mStat.sessions++;

    riskEngine.startDay(session);
    const dayCandidates = candidateTradesByDate.get(dateStr) || [];

    for (const trade of dayCandidates) {
        const riskCheck = riskEngine.evaluateTradeSignal(trade, trade.entryTime);
        if (!riskCheck.allowed) continue;

        const lots = riskCheck.lotSize;
        mStat.maxLots = Math.max(mStat.maxLots, lots);
        const currentQty = lots * NIFTY_BASE_LOT_SIZE;

        const greeks = simulateOptionTrade(trade, {
            lotSize: currentQty,
            slippagePoints: 1.0,
            useGreeks: true
        });

        riskEngine.recordTrade(trade, greeks, lots);

        totalTrades++;
        mStat.trades++;
        mStat.pnl += greeks.netRupees;

        const theta = greeks.thetaDecayPoints * currentQty;
        const gamma = (greeks.deltaPoints - (trade.pnlPoints * 0.50)) * currentQty;
        totalThetaPaid += theta;
        totalGammaBoost += gamma;
        mStat.theta += theta;
        mStat.gamma += gamma;

        if (greeks.netRupees > 0) {
            totalWins++;
            mStat.wins++;
        } else {
            totalLosses++;
            mStat.losses++;
        }
    }

    mStat.endingBal = riskEngine.capital;
});

const netTradingProfit = Number((riskEngine.capital - totalDeposited).toFixed(2));
const roi = Number(((netTradingProfit / totalDeposited) * 100).toFixed(1));
const winRate = totalTrades > 0 ? Number(((totalWins / totalTrades) * 100).toFixed(1)) : 0;
const peakDD = Number((((riskEngine.peakBalance - riskEngine.capital) / riskEngine.peakBalance) * 100).toFixed(1));

console.log('------------------------------------------------------------------------------------------------------------------------');
console.log('Month   | Sessions | SIP Added | Max Lots | Trades | Win Rate | Theta Paid   | Gamma Boost  | Month Trading P&L | Ending Balance');
console.log('------------------------------------------------------------------------------------------------------------------------');

monthlyStats.forEach((m, mKey) => {
    const sipStr = m.sipAdded > 0 ? `+₹${m.sipAdded.toLocaleString('en-IN')}` : '₹0';
    const lotsStr = `${m.maxLots} Lots`.padStart(8, ' ');
    const wr = m.trades > 0 ? ((m.wins / m.trades) * 100).toFixed(1) + '%' : '0.0%';
    const pnlStr = `${m.pnl >= 0 ? '+₹' : '-₹'}${Math.abs(m.pnl).toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(17, ' ');
    const balStr = `₹${m.endingBal.toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(16, ' ');
    const thetaStr = `-₹${m.theta.toLocaleString('en-IN', {minimumFractionDigits: 0})}`.padStart(12, ' ');
    const gammaStr = `+₹${m.gamma.toLocaleString('en-IN', {minimumFractionDigits: 0})}`.padStart(12, ' ');

    console.log(`${mKey} | ${String(m.sessions).padStart(8, ' ')} | ${sipStr.padStart(9, ' ')} | ${lotsStr} | ${String(m.trades).padStart(6, ' ')} | ${wr.padStart(8, ' ')} | ${thetaStr} | ${gammaStr} | ${pnlStr} | ${balStr}`);
});

console.log('------------------------------------------------------------------------------------------------------------------------\n');

console.log('========================================================================================================');
console.log('                 1-YEAR RISK-ENGINE PROTECTED COMPOUNDING SCORECARD                                     ');
console.log('========================================================================================================');
console.log(` • Initial Capital:                  ₹${INITIAL_CAPITAL.toLocaleString('en-IN')}`);
console.log(` • Total Monthly SIP Deposited:      +₹${(totalDeposited - INITIAL_CAPITAL).toLocaleString('en-IN')} (₹5,000 × 11 Months)`);
console.log(` • Total Capital Deposited:          ₹${totalDeposited.toLocaleString('en-IN')}`);
console.log(` • Final Account Balance:            ₹${riskEngine.capital.toLocaleString('en-IN', {minimumFractionDigits: 2})} 🚀🚀`);
console.log(` • Pure Algorithmic Trading Profit:  +₹${netTradingProfit.toLocaleString('en-IN', {minimumFractionDigits: 2})} (+${roi}% ROI)`);
console.log(` • Account Growth Multiplier:        ${(riskEngine.capital / totalDeposited).toFixed(2)}x on total cash deposited`);
console.log(` • Total Trades Executed:            ${totalTrades}`);
console.log(` • Winning Trades:                   ${totalWins} (${winRate}%)`);
console.log(` • Losing Trades:                    ${totalLosses} (${((totalLosses / totalTrades) * 100).toFixed(1)}%)`);
console.log(` • Peak Balance Reached:             ₹${riskEngine.peakBalance.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log(` • Lowest Balance Recorded:          ₹${riskEngine.lowestBalance.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log(` • Maximum Peak Drawdown:            ${peakDD}% (vs 74.6% in Raw Compounding!)`);
console.log(` • Total Theta Paid to Sellers:      -₹${totalThetaPaid.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log(` • Total Gamma Boost Captured:       +₹${totalGammaBoost.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log('--------------------------------------------------------------------------------------------------------');
console.log('                 CIRCUIT BREAKER AUDIT                                                                  ');
console.log('--------------------------------------------------------------------------------------------------------');
console.log(` • Daily Kill Switch Triggered:      ${riskEngine.metrics.dailyKillSwitchFired} times`);
console.log(` • Weekly Kill Switch Triggered:     ${riskEngine.metrics.weeklyKillSwitchFired} times`);
console.log(` • Regimes Encountered:              TRENDING: ${riskEngine.metrics.regimesEncountered.TRENDING}, RANGING: ${riskEngine.metrics.regimesEncountered.RANGING}, HIGH_VOLATILITY: ${riskEngine.metrics.regimesEncountered.HIGH_VOLATILITY}`);
console.log('========================================================================================================\n');

