const mongoose = require('mongoose');

const strategyConfigSchema = new mongoose.Schema({
    // 14 Strategies ON/OFF states
    strategies: {
        OD: { type: Boolean, default: true, name: 'Open Drive Pattern' },
        ODR: { type: Boolean, default: true, name: 'Open Drive Rejection' },
        PPT: { type: Boolean, default: true, name: 'Pivot Pressure Trade' },
        STAR: { type: Boolean, default: true, name: 'Morning & Evening Star' },
        VIRGIN_CPR: { type: Boolean, default: true, name: 'Virgin CPR Reversal' },
        VCPR: { type: Boolean, default: true, name: 'Virgin CPR Reversal' },
        RCR: { type: Boolean, default: true, name: 'Red Candle Retracement' },
        GCR: { type: Boolean, default: true, name: 'Green Candle Retracement (8 EMA Bounce)' },
        GAP_REJECTION: { type: Boolean, default: true, name: 'Gap Rejection Pattern' },
        CPR_BO: { type: Boolean, default: true, name: 'CPR Breakout (CPR BO)' },
        GAP_FILL: { type: Boolean, default: true, name: 'Gap Fill Breakout' },
        GAP_FILL_BO: { type: Boolean, default: true, name: 'Gap Fill Breakout' },
        M_REVERSAL: { type: Boolean, default: true, name: 'Double Top (M Reversal)' },
        W_REVERSAL: { type: Boolean, default: true, name: 'Double Bottom (W Reversal)' },
        RCBO: { type: Boolean, default: true, name: 'Red Candle Breakout' },
        GCBO: { type: Boolean, default: true, name: 'Green Candle Breakdown' },
    },
    // Multi-Index Toggles
    indices: {
        NIFTY: { type: Boolean, default: true },
        BANKNIFTY: { type: Boolean, default: true },
        FINNIFTY: { type: Boolean, default: true },
    },
    autoTradingEnabled: {
        type: Boolean,
        default: true,
    }
}, {
    timestamps: true,
    strict: false
});

// Singleton helper to get or initialize default config
strategyConfigSchema.statics.getOrCreateDefault = async function () {
    let config = await this.findOne();
    if (!config) {
        config = await this.create({
            strategies: {
                OD: true,
                ODR: true,
                PPT: true,
                STAR: true,
                VIRGIN_CPR: true,
                RCR: true,
                GCR: true,
                GAP_REJECTION: true,
                CPR_BO: true,
                GAP_FILL: true,
                M_REVERSAL: true,
                W_REVERSAL: true,
                RCBO: true,
                GCBO: true,
            },
            indices: {
                NIFTY: true,
                BANKNIFTY: true,
                FINNIFTY: true,
            },
            autoTradingEnabled: true,
        });
    }
    return config;
};

module.exports = mongoose.model('StrategyConfig', strategyConfigSchema);

