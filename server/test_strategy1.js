const { evaluateODPattern } = require('./src/strategies/odPattern');
const { calculateCPR, calculateStandardPivots } = require('./src/utils/pivots');

console.log('====================================================');
console.log('TESTING STRATEGY 1: OD PATTERN (OPEN DRIVE)');
console.log('====================================================\n');

// Mock Previous Day Data for Nifty:
// Yesterday High: 24500, Low: 24300, Close: 24450
const dailyOHLC = {
    open: 24350,
    high: 24500,
    low: 24300,
    close: 24450
};

// Case 1: Valid Bullish OD Pattern with 2:1 R:R
// Candle 1 opens at 24480, closes at 24530 (above PDH 24500), low is 24470.
// Entry = 24530. PDH is 24500. Risk ~ 30 pts.
// Next resistance (Daily R1 = 2 * 24416.67 - 24300 = 24533? Let's check where pivots land)
const candle1_bullish_valid = {
    open: 24480,
    high: 24540,
    low: 24480,
    close: 24530,
    time: '2026-10-29T09:20:00.000Z'
};

const result1 = evaluateODPattern(
    candle1_bullish_valid,
    { dailyOHLC },
    { minRiskReward: 2.0, clusterBuffer: 10, symbol: 'NIFTY' }
);

console.log('--- TEST 1: Bullish OD Breakout ---');
console.log('Triggered:', result1.triggered);
console.log('Status:', result1.status);
console.log('Direction:', result1.direction);
console.log('Action:', result1.action);
console.log('Entry:', result1.entryPrice);
console.log('Stop Loss:', result1.stopLoss, `(${result1.slType})`);
console.log('Target:', result1.target, `(${result1.targetType})`);
console.log('Risk Points:', result1.riskPoints);
console.log('Reward Points:', result1.rewardPoints);
console.log('R:R Ratio:', result1.riskRewardRatio + ':1');
console.log('Reasons:\n - ' + result1.reasons.join('\n - '));
console.log('\n----------------------------------------------------\n');

// Case 2: Bullish OD Breakout where Resistance is TOO CLOSE (R:R < 2:1)
// Entry = 24580, SL = 24500 (Risk = 80 pts).
// If Daily R1 is at 24600 (Reward = only 20 pts). R:R = 0.25:1. Must be rejected!
const candle1_bullish_low_rr = {
    open: 24510,
    high: 24590,
    low: 24500,
    close: 24580,
    time: '2026-10-29T09:20:00.000Z'
};

const result2 = evaluateODPattern(
    candle1_bullish_low_rr,
    { dailyOHLC },
    { minRiskReward: 2.0, clusterBuffer: 10, symbol: 'NIFTY' }
);

console.log('--- TEST 2: Bullish OD with Low R:R (< 2:1) ---');
console.log('Triggered:', result2.triggered);
console.log('Status:', result2.status);
console.log('Risk Points:', result2.riskPoints);
console.log('Reward Points:', result2.rewardPoints);
console.log('R:R Ratio:', result2.riskRewardRatio + ':1');
console.log('Reasons:\n - ' + result2.reasons.join('\n - '));
console.log('\n----------------------------------------------------\n');

// Case 4: Bullish OD Breakout where candle breaks PDH and Daily R1, targeting Daily R2 with > 2:1 R:R
// Daily OHLC: High: 24500, Low: 24300, Close: 24450.
// Pivot: 24416.67, R1: 24533.34, R2: 24616.67
// Candle 1 breaks above PDH & R1, closes at 24540 with Low 24505.
// SL at PDH (24500) -> Risk = 40 pts. Target at R2 (24616.67) -> Reward = 76.67 pts (~1.92:1).
// If Low is 24515 (SL = 24515, Risk = 25 pts) -> Reward 76.67 pts -> R:R = 3.07:1 (> 2:1)!
const candle1_bullish_clean_pass = {
    open: 24515,
    high: 24538,
    low: 24515,
    close: 24535,
    time: '2026-10-29T09:20:00.000Z'
};

const result4 = evaluateODPattern(
    candle1_bullish_clean_pass,
    { dailyOHLC },
    { minRiskReward: 2.0, clusterBuffer: 10, symbol: 'NIFTY' }
);

console.log('--- TEST 4: Clean Bullish OD Breakout with >= 2:1 R:R ---');
console.log('Triggered:', result4.triggered);
console.log('Status:', result4.status);
console.log('Action:', result4.action);
console.log('Entry:', result4.entryPrice);
console.log('Stop Loss:', result4.stopLoss, `(${result4.slType})`);
console.log('Target:', result4.target, `(${result4.targetType})`);
console.log('Risk Points:', result4.riskPoints);
console.log('Reward Points:', result4.rewardPoints);
console.log('R:R Ratio:', result4.riskRewardRatio + ':1');
console.log('Reasons:\n - ' + result4.reasons.join('\n - '));
console.log('====================================================');
