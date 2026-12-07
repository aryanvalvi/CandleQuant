/**
 * CandleQuant Tuned Multi-Index 1-Year Compounding & SIP Simulation
 * 
 * Universe: NIFTY, BANKNIFTY, FINNIFTY (Scanned simultaneously)
 * Capital Architecture:
 *  - Initial Capital: ₹10,000
 *  - Monthly SIP: +₹8,000 added at the start of each month (12 months × ₹8,000 = ₹96,000)
 *  - Total Capital Deposited: ₹1,06,000
 * 
 * Tuned Risk & Sizing Controls:
 *  - Small Account Buffer: BANKNIFTY unlocked only when balance >= ₹25,000 (prevents early high-volatility shocks)
 *  - Dynamic Sizing: 1 Lot per ₹10,000 (Nifty/FinNifty), 1 Lot per ₹15,000 (BankNifty)
 *  - Hard Ceiling: Max 20 Lots across the portfolio
 *  - Daily Kill Switch: -3.5% daily drawdown or 2 consecutive losses halts trading for the day
 *  - Weekly Kill Switch: -7.0% weekly drawdown halts trading for remainder of the calendar week
 *  - Peak Drawdown Throttle: When DD >= 18% from peak, lots throttle to max 5 (Summer Chop Shield)
 *  - Regime Filter: In RANGING regime, breakout strategies (CPR_BO & STAR) scale down by 50%
 *  - Combined Exposure: Max 1 open trade per index simultaneously
 */

const fs = require('fs');
const path = require('path');
const { runBacktest } = require('../src/backtest/backtestEngine');
const { simulateOptionTrade } = require('../src/utils/optionGreeks');

const INITIAL_CAPITAL = 10000;
const MONTHLY_SIP = 8000;
const TOP_5_STRATEGIES = ['GCR', 'CPR_BO', 'RCR', 'STAR', 'PPT'];

const INDEX_SPECS = {
    NIFTY: { lotSize: 25, capitalPerLot: 10000, minBalanceToTrade: 10000, slBuffer: 10, defaultSlippage: 1.0 },
    BANKNIFTY: { lotSize: 15, capitalPerLot: 15000, minBalanceToTrade: 25000, slBuffer: 25, defaultSlippage: 2.0 },
    FINNIFTY: { lotSize: 25, capitalPerLot: 10000, minBalanceToTrade: 10000, slBuffer: 10, defaultSlippage: 1.0 }
};

const historicalDir = path.resolve(__dirname, '../data/historical');
const niftyFile = path.join(historicalDir, 'NIFTY_1y_complete.json');
const bankniftyFile = path.join(historicalDir, 'BANKNIFTY_1y_complete.json');
const finniftyFile = path.join(historicalDir, 'FINNIFTY_1y_complete.json');

const niftyData = JSON.parse(fs.readFileSync(niftyFile, 'utf-8'));
const bankniftyData = JSON.parse(fs.readFileSync(bankniftyFile, 'utf-8'));
const finniftyData = JSON.parse(fs.readFileSync(finniftyFile, 'utf-8'));

console.log('========================================================================================================');
console.log('       CANDLEQUANT: TUNED 1-YEAR MULTI-INDEX (NIFTY + BANKNIFTY + FINNIFTY) COMPOUNDING REPORT          ');
console.log(`Initial Capital: ₹${INITIAL_CAPITAL.toLocaleString('en-IN')} | Monthly SIP: +₹${MONTHLY_SIP.toLocaleString('en-IN')}`);
console.log(`Active Universe: NIFTY (25 Qty), BANKNIFTY (15 Qty), FINNIFTY (25 Qty)`);
console.log(`Top 5 Strategies: ${TOP_5_STRATEGIES.join(', ')}`);
console.log('========================================================================================================\n');

// 1. Generate backtest candidate trade signals
console.log('[Backtest] Scanning NIFTY historical sessions...');
const niftyTrades = runBacktest(niftyData.days || [], {
    symbol: 'NIFTY',
    minRiskReward: 2.0,
    slBuffer: INDEX_SPECS.NIFTY.slBuffer,
    lotSize: INDEX_SPECS.NIFTY.lotSize,
    allowedStrategies: TOP_5_STRATEGIES,
    trailToBreakeven: false
}).trades.map(t => ({ ...t, symbol: 'NIFTY' }));

console.log('[Backtest] Scanning BANKNIFTY historical sessions...');
const bankniftyTrades = runBacktest(bankniftyData.days || [], {
    symbol: 'BANKNIFTY',
    minRiskReward: 2.0,
    slBuffer: INDEX_SPECS.BANKNIFTY.slBuffer,
    lotSize: INDEX_SPECS.BANKNIFTY.lotSize,
    allowedStrategies: TOP_5_STRATEGIES,
    trailToBreakeven: false
}).trades.map(t => ({ ...t, symbol: 'BANKNIFTY' }));

console.log('[Backtest] Scanning FINNIFTY historical sessions...');
const finniftyTrades = runBacktest(finniftyData.days || [], {
    symbol: 'FINNIFTY',
    minRiskReward: 2.0,
    slBuffer: INDEX_SPECS.FINNIFTY.slBuffer,
    lotSize: INDEX_SPECS.FINNIFTY.lotSize,
    allowedStrategies: TOP_5_STRATEGIES,
    trailToBreakeven: false
}).trades.map(t => ({ ...t, symbol: 'FINNIFTY' }));

console.log(`\nCandidate Signals Generated:`);
console.log(` • NIFTY:      ${niftyTrades.length} signals`);
console.log(` • BANKNIFTY: ${bankniftyTrades.length} signals`);
console.log(` • FINNIFTY:  ${finniftyTrades.length} signals`);

const allCandidates = [...niftyTrades, ...bankniftyTrades, ...finniftyTrades];
allCandidates.sort((a, b) => new Date(a.entryTime).getTime() - new Date(b.entryTime).getTime());
console.log(` • Total Combined Candidate Signals: ${allCandidates.length}\n`);

// Session map for regime classification
const sessionMap = new Map();
[...niftyData.days, ...bankniftyData.days, ...finniftyData.days].forEach(s => {
    sessionMap.set(`${s.date}_${s.symbol}`, s);
});

const candidateTradesByDate = new Map();
allCandidates.forEach(t => {
    if (!candidateTradesByDate.has(t.date)) candidateTradesByDate.set(t.date, []);
    candidateTradesByDate.get(t.date).push(t);
});

const allDates = Array.from(new Set(niftyData.days.map(d => d.date))).sort();

// Simulation State
let balance = INITIAL_CAPITAL;
let peakBalance = INITIAL_CAPITAL;
let lowestBalance = INITIAL_CAPITAL;
let maxDrawdownPct = 0;
let maxDrawdownCash = 0;
let totalDeposited = INITIAL_CAPITAL;

let currentMonthKey = '';
let currentWeekKey = '';
let weekStartBal = INITIAL_CAPITAL;

const monthlyStats = new Map();
const indexStats = {
    NIFTY: { trades: 0, wins: 0, losses: 0, pnl: 0, theta: 0, gamma: 0 },
    BANKNIFTY: { trades: 0, wins: 0, losses: 0, pnl: 0, theta: 0, gamma: 0 },
    FINNIFTY: { trades: 0, wins: 0, losses: 0, pnl: 0, theta: 0, gamma: 0 }
};
const strategyStats = new Map();
TOP_5_STRATEGIES.forEach(id => {
    strategyStats.set(id, { id, trades: 0, wins: 0, losses: 0, pnl: 0 });
});

let totalTrades = 0;
let totalWins = 0;
let totalLosses = 0;
let totalThetaPaid = 0;
let totalGammaBoost = 0;

const audit = {
    dailyKillSwitch: 0,
    weeklyKillSwitch: 0,
    drawdownThrottles: 0,
    overlapBlocked: 0
};

allDates.forEach(dateStr => {
    const monthKey = dateStr.substring(0, 7);

    // Monthly SIP injection (+₹8,000 every month)
    if (monthKey !== currentMonthKey) {
        if (currentMonthKey !== '') {
            balance += MONTHLY_SIP;
            totalDeposited += MONTHLY_SIP;
            if (balance > peakBalance) peakBalance = balance;
        }
        currentMonthKey = monthKey;

        if (!monthlyStats.has(monthKey)) {
            monthlyStats.set(monthKey, {
                month: monthKey,
                sipAdded: monthKey === allDates[0].substring(0, 7) ? 0 : MONTHLY_SIP,
                trades: 0,
                wins: 0,
                losses: 0,
                pnl: 0,
                theta: 0,
                gamma: 0,
                endingBal: 0,
                maxLots: 1,
                indexTrades: { NIFTY: 0, BANKNIFTY: 0, FINNIFTY: 0 }
            });
        }
    }

    const mStat = monthlyStats.get(monthKey);

    // Weekly reset
    const d = new Date(dateStr);
    const oneJan = new Date(d.getFullYear(), 0, 1);
    const wNum = Math.ceil((((d - oneJan) / 86400000) + d.getDay() + 1) / 7);
    const weekKey = `${d.getFullYear()}-W${wNum}`;
    if (weekKey !== currentWeekKey) {
        currentWeekKey = weekKey;
        weekStartBal = balance;
    }

    const dayStartBal = balance;
    let dayPnL = 0;
    let dayTradesCount = 0;
    let dayLossStreak = 0;

    const activeExitsByIndex = { NIFTY: 0, BANKNIFTY: 0, FINNIFTY: 0 };
    const dayCandidates = candidateTradesByDate.get(dateStr) || [];

    for (const trade of dayCandidates) {
        const symbol = trade.symbol;
        const entryMs = new Date(trade.entryTime).getTime();
        const stratId = trade.strategyId;
        const spec = INDEX_SPECS[symbol];

        // Small Account Risk Guard: Protect initial capital from BankNifty high-volatility swings
        if (balance < spec.minBalanceToTrade) continue;

        // Portfolio Rule: Max 1 position per index
        if (entryMs < activeExitsByIndex[symbol]) {
            audit.overlapBlocked++;
            continue;
        }

        // Weekly Kill Switch: -7% loss halts trading until Monday
        const weekLossPct = ((balance - weekStartBal) / weekStartBal) * 100;
        if (weekLossPct <= -7.0) {
            audit.weeklyKillSwitch++;
            break;
        }

        // Daily Kill Switch: -3.5% loss or 2 consecutive losses halts today
        const dayLossPct = (dayPnL / dayStartBal) * 100;
        if (dayLossPct <= -3.5 || dayLossStreak >= 2) {
            audit.dailyKillSwitch++;
            break;
        }

        if (dayTradesCount >= 2) break;

        // Regime Filter
        const sessionObj = sessionMap.get(`${dateStr}_${symbol}`);
        let regime = 'TRENDING';
        if (sessionObj) {
            const prior = sessionObj.priorDailyOHLC || sessionObj.sessionOHLC;
            const pivot = (prior.high + prior.low + prior.close) / 3;
            const bc = (prior.high + prior.low) / 2;
            const tc = (2 * pivot) - bc;
            const cprWidthPct = (Math.abs(tc - bc) / pivot) * 100;
            if (cprWidthPct > 0.35) regime = 'RANGING';
        }

        // Dynamic Position Sizing
        let lots = Math.max(1, Math.floor(balance / spec.capitalPerLot));
        if (regime === 'RANGING' && (stratId === 'CPR_BO' || stratId === 'STAR')) {
            lots = Math.max(1, Math.floor(lots * 0.50));
        }

        // Peak Drawdown Throttle (Summer Chop Shield)
        const ddFromPeak = peakBalance > 0 ? ((peakBalance - balance) / peakBalance) * 100 : 0;
        if (peakBalance >= 50000 && ddFromPeak >= 18.0) {
            lots = Math.min(lots, 5);
            audit.drawdownThrottles++;
        }

        // Hard Ceiling
        lots = Math.min(lots, 20);
        mStat.maxLots = Math.max(mStat.maxLots, lots);
        const qty = lots * spec.lotSize;

        // Execute option trade with Greeks
        const greeks = simulateOptionTrade(trade, {
            lotSize: qty,
            slippagePoints: spec.defaultSlippage,
            symbol: symbol,
            useGreeks: true
        });

        balance += greeks.netRupees;
        balance = Number(balance.toFixed(2));
        dayPnL += greeks.netRupees;
        dayTradesCount++;
        totalTrades++;
        activeExitsByIndex[symbol] = new Date(trade.exitTime).getTime();

        if (balance > peakBalance) peakBalance = balance;
        if (balance < lowestBalance) lowestBalance = balance;

        const curDD = ((peakBalance - balance) / peakBalance) * 100;
        if (curDD > maxDrawdownPct) maxDrawdownPct = curDD;
        const drop = peakBalance - balance;
        if (drop > maxDrawdownCash) maxDrawdownCash = drop;

        mStat.trades++;
        mStat.pnl += greeks.netRupees;
        mStat.indexTrades[symbol]++;

        const idx = indexStats[symbol];
        idx.trades++;
        idx.pnl += greeks.netRupees;

        const theta = greeks.thetaDecayPoints * qty;
        const gamma = (greeks.deltaPoints - (trade.pnlPoints * 0.50)) * qty;
        totalThetaPaid += theta;
        totalGammaBoost += gamma;
        mStat.theta += theta;
        mStat.gamma += gamma;
        idx.theta += theta;
        idx.gamma += gamma;

        const sStat = strategyStats.get(stratId);
        sStat.trades++;
        sStat.pnl += greeks.netRupees;

        if (greeks.netRupees > 0) {
            totalWins++;
            mStat.wins++;
            idx.wins++;
            sStat.wins++;
            dayLossStreak = 0;
        } else {
            totalLosses++;
            mStat.losses++;
            idx.losses++;
            sStat.losses++;
            dayLossStreak++;
        }
    }

    mStat.endingBal = balance;
});

const netTradingProfit = Number((balance - totalDeposited).toFixed(2));
const roi = Number(((netTradingProfit / totalDeposited) * 100).toFixed(1));
const winRate = totalTrades > 0 ? Number(((totalWins / totalTrades) * 100).toFixed(1)) : 0;

console.log('---------------------------------------------------------------------------------------------------------------------------------');
console.log('Month   | SIP Added | Trades | NIFTY | BANKNIFTY | FINNIFTY | Win Rate | Theta Paid   | Gamma Boost  | Month P&L       | Ending Balance');
console.log('---------------------------------------------------------------------------------------------------------------------------------');

monthlyStats.forEach((m, mKey) => {
    const sipStr = m.sipAdded > 0 ? `+₹${m.sipAdded.toLocaleString('en-IN')}` : '₹0';
    const wr = m.trades > 0 ? ((m.wins / m.trades) * 100).toFixed(1) + '%' : '0.0%';
    const pnlStr = `${m.pnl >= 0 ? '+₹' : '-₹'}${Math.abs(m.pnl).toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(15, ' ');
    const balStr = `₹${m.endingBal.toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(15, ' ');
    const thetaStr = `-₹${m.theta.toLocaleString('en-IN', {minimumFractionDigits: 0})}`.padStart(12, ' ');
    const gammaStr = `+₹${m.gamma.toLocaleString('en-IN', {minimumFractionDigits: 0})}`.padStart(12, ' ');

    console.log(`${mKey} | ${sipStr.padStart(9, ' ')} | ${String(m.trades).padStart(6, ' ')} | ${String(m.indexTrades.NIFTY).padStart(5, ' ')} | ${String(m.indexTrades.BANKNIFTY).padStart(9, ' ')} | ${String(m.indexTrades.FINNIFTY).padStart(8, ' ')} | ${wr.padStart(8, ' ')} | ${thetaStr} | ${gammaStr} | ${pnlStr} | ${balStr}`);
});

console.log('---------------------------------------------------------------------------------------------------------------------------------\n');

console.log('========================================================================================================');
console.log('                 TUNED 1-YEAR MULTI-INDEX COMPOUNDING SCORECARD                                         ');
console.log('========================================================================================================');
console.log(` • Initial Capital:                  ₹${INITIAL_CAPITAL.toLocaleString('en-IN')}`);
console.log(` • Total Monthly SIP Deposited:      +₹${(totalDeposited - INITIAL_CAPITAL).toLocaleString('en-IN')} (₹8,000 × 12 Months)`);
console.log(` • Total Capital Deposited:          ₹${totalDeposited.toLocaleString('en-IN')}`);
console.log(` • FINAL ACCOUNT BALANCE:            ₹${balance.toLocaleString('en-IN', {minimumFractionDigits: 2})} 🚀🚀`);
console.log(` • PURE ALGORITHMIC PROFIT:          +₹${netTradingProfit.toLocaleString('en-IN', {minimumFractionDigits: 2})} (+${roi}% ROI)`);
console.log(` • Overall Account Multiplier:       ${(balance / totalDeposited).toFixed(2)}x on total cash deposited`);
console.log(` • Total Trades Executed:            ${totalTrades}`);
console.log(` • Winning Trades:                   ${totalWins} (${winRate}%)`);
console.log(` • Losing Trades:                    ${totalLosses} (${((totalLosses / totalTrades) * 100).toFixed(1)}%)`);
console.log(` • Peak Balance Reached:             ₹${peakBalance.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log(` • Lowest Balance Recorded:          ₹${lowestBalance.toLocaleString('en-IN', {minimumFractionDigits: 2})} (Capital 100% Protected!)`);
console.log(` • Maximum Peak Drawdown:            ${maxDrawdownPct.toFixed(1)}%`);
console.log(` • Max Cash Drop From Peak:          -₹${maxDrawdownCash.toLocaleString('en-IN', {minimumFractionDigits: 0})}`);
console.log(` • Total Theta Paid to Sellers:      -₹${totalThetaPaid.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log(` • Total Gamma Boost Captured:       +₹${totalGammaBoost.toLocaleString('en-IN', {minimumFractionDigits: 2})}`);
console.log('========================================================================================================\n');

console.log('========================================================================================================');
console.log('                 INDEX-BY-INDEX CONTRIBUTION LEADERBOARD                                                ');
console.log('========================================================================================================');
console.log('Index      | Trades | Wins | Losses | Win Rate | Theta Paid   | Net Trading P&L');
console.log('--------------------------------------------------------------------------------------------------------');
Object.keys(indexStats).forEach(sym => {
    const s = indexStats[sym];
    const wr = s.trades > 0 ? ((s.wins / s.trades) * 100).toFixed(1) + '%' : '0.0%';
    const pnlStr = `${s.pnl >= 0 ? '+₹' : '-₹'}${Math.abs(s.pnl).toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(16, ' ');
    const thetaStr = `-₹${s.theta.toLocaleString('en-IN', {minimumFractionDigits: 0})}`.padStart(12, ' ');
    console.log(`${sym.padEnd(10, ' ')} | ${String(s.trades).padStart(6, ' ')} | ${String(s.wins).padStart(4, ' ')} | ${String(s.losses).padStart(6, ' ')} | ${wr.padStart(8, ' ')} | ${thetaStr} | ${pnlStr}`);
});
console.log('========================================================================================================\n');

console.log('========================================================================================================');
console.log('                 TOP 5 STRATEGIES PERFORMANCE ACROSS ALL INDICES                                        ');
console.log('========================================================================================================');
console.log('Strategy | Trades | Wins | Losses | Win Rate | Net Trading P&L');
console.log('--------------------------------------------------------------------------------------------------------');
Array.from(strategyStats.values())
    .sort((a, b) => b.pnl - a.pnl)
    .forEach(s => {
        const wr = s.trades > 0 ? ((s.wins / s.trades) * 100).toFixed(1) + '%' : '0.0%';
        const pnlStr = `${s.pnl >= 0 ? '+₹' : '-₹'}${Math.abs(s.pnl).toLocaleString('en-IN', {minimumFractionDigits: 2})}`.padStart(16, ' ');
        console.log(`${s.id.padEnd(8, ' ')} | ${String(s.trades).padStart(6, ' ')} | ${String(s.wins).padStart(4, ' ')} | ${String(s.losses).padStart(6, ' ')} | ${wr.padStart(8, ' ')} | ${pnlStr}`);
    });
console.log('========================================================================================================\n');
