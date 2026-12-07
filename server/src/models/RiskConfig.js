const mongoose = require('mongoose');

const riskConfigSchema = new mongoose.Schema({
    accountEquity: {
        type: Number,
        default: 38683.75,
    },
    baseCapital: {
        type: Number,
        default: 10000.00,
    },
    peakEquity: {
        type: Number,
        default: 38683.75,
    },
    dailyLossLimitPct: {
        type: Number,
        default: 3.5, // -3.5%
    },
    weeklyLossLimitPct: {
        type: Number,
        default: 7.0, // -7.0%
    },
    maxDailyTrades: {
        type: Number,
        default: 2, // Max trades allowed per day (user-configurable)
    },
    maxDailyLossStreak: {
        type: Number,
        default: 2, // Consecutive SL hits before daily kill switch fires (user-configurable)
    },
    peakDrawdownThrottlePct: {
        type: Number,
        default: 18.0, // -18% cuts lots to <= 5
    },
    maxLotsCeiling: {
        type: Number,
        default: 20,
    },
    bankniftyCapitalBarrier: {
        type: Number,
        default: 25000,
    },
    dailyKillSwitchActive: {
        type: Boolean,
        default: false,
    },
    weeklyKillSwitchActive: {
        type: Boolean,
        default: false,
    },
    consecutiveLossStreak: {
        type: Number,
        default: 0,
    },
    marketRegime: {
        type: String,
        enum: ['TRENDING', 'RANGING', 'HIGH_VOLATILITY'],
        default: 'TRENDING',
    },
    paperTradingMode: {
        type: Boolean,
        default: true,
    },
    liveRealTradingArmed: {
        type: Boolean,
        default: false, // Explicit user confirmation toggle required for real-money execution
    }
}, {
    timestamps: true,
});

module.exports = mongoose.model('RiskConfig', riskConfigSchema);

