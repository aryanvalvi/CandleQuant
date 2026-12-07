/**
 * Backtest Execution CLI Runner
 * 
 * Usage:
 *   node server/scripts/runBacktest.js [optional: symbol e.g. NIFTY]
 */

const fs = require('fs');
const path = require('path');
const { runBacktest } = require('../src/backtest/backtestEngine');
const { generateBenchmarkSessions } = require('../src/backtest/mockDataGenerator');

const symbol = (process.argv[2] || 'NIFTY').toUpperCase();
const dataFilePath = path.resolve(__dirname, `../data/historical/${symbol}_5m.json`);

let historicalDays = [];
let dataSourceName = '';

if (fs.existsSync(dataFilePath)) {
    console.log(`[BacktestCLI] Loading real historical data from: ${dataFilePath}`);
    const rawData = JSON.parse(fs.readFileSync(dataFilePath, 'utf-8'));
    historicalDays = rawData.days || [];
    dataSourceName = `Angel One SmartAPI (${rawData.startDate} to ${rawData.endDate})`;
} else {
    console.log(`[BacktestCLI] No cached file found at ${dataFilePath}.`);
    console.log(`[BacktestCLI] Loading benchmark simulation dataset (30 market sessions)...`);
    historicalDays = generateBenchmarkSessions(30, 24300);
    dataSourceName = `Benchmark Simulation Suite (30 Trading Sessions / 2,250 Candles)`;
}

// Execute Backtest
const result = runBacktest(historicalDays, {
    symbol,
    minRiskReward: 2.0,
    slBuffer: 10,
    lotSize: symbol.includes('BANK') ? 15 : 25
});

const s = result.summary;

console.log('\n========================================================================================');
console.log(`                      BACKTEST PERFORMANCE REPORT - ${symbol}                      `);
console.log(`Data Source: ${dataSourceName}`);
console.log('========================================================================================\n');

console.log('--- PORTFOLIO SUMMARY ---');
console.log(` • Total Trading Sessions: ${s.totalTradingDays} days`);
console.log(` • Total Trades Executed:  ${s.totalTrades}`);
console.log(` • Winning Trades:         ${s.wins} (${s.winRatePercent}%)`);
console.log(` • Losing Trades:          ${s.losses} (${(100 - s.winRatePercent).toFixed(1)}%)`);
console.log(` • Breakeven / Flat:       ${s.breakevens}`);
console.log(` • Gross Profit Points:    +${s.grossProfitPoints} pts`);
console.log(` • Gross Loss Points:      -${s.grossLossPoints} pts`);
console.log(` • Net Points P&L:         ${s.netPoints >= 0 ? '+' : ''}${s.netPoints} pts`);
console.log(` • Profit Factor:          ${s.profitFactor}`);
console.log(` • Estimated Net P&L:      ₹${s.netPnLRupees.toLocaleString('en-IN')} (1 lot of ${s.lotSize})`);
console.log(` • Max Drawdown:           -${s.maxDrawdownPoints} pts`);
console.log(` • Avg Points / Trade:     ${s.avgPointsPerTrade} pts`);

console.log('\n========================================================================================');
console.log('                      STRATEGY LEADERBOARD & PERFORMANCE RANKING                        ');
console.log('========================================================================================');
console.log('Rank | Strategy Name                          | Trades | Win %  | Net Pts   | Profit Factor');
console.log('----------------------------------------------------------------------------------------');

result.strategyRanking.forEach((strat, idx) => {
    const rankStr = String(idx + 1).padStart(4, ' ');
    const nameStr = strat.name.padEnd(38, ' ');
    const tradesStr = String(strat.trades).padStart(6, ' ');
    const winRateStr = `${strat.winRate}%`.padStart(6, ' ');
    const netPtsStr = `${strat.netPoints >= 0 ? '+' : ''}${strat.netPoints}`.padStart(9, ' ');
    const pfStr = String(strat.profitFactor).padStart(13, ' ');
    console.log(`${rankStr} | ${nameStr} | ${tradesStr} | ${winRateStr} | ${netPtsStr} | ${pfStr}`);
});

console.log('----------------------------------------------------------------------------------------\n');

if (result.trades.length > 0) {
    console.log('--- RECENT COMPLETED TRADES SAMPLE (First 5 Trades) ---');
    result.trades.slice(0, 5).forEach(t => {
        console.log(`[${t.date} ${t.entryTime.split('T')[1]?.substring(0, 5)}] ${t.strategyId} | ${t.action} @ ${t.entryPrice} -> Exit @ ${t.exitPrice} (${t.exitReason}) | P&L: ${t.pnlPoints >= 0 ? '+' : ''}${t.pnlPoints} pts (₹${t.pnlRupees}) | ${t.outcome}`);
    });
}

console.log('\n========================================================================================');

