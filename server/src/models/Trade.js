const mongoose = require('mongoose');

const tradeSchema = new mongoose.Schema({
    tradeId: {
        type: String,
        required: true,
        unique: true,
        index: true,
    },
    strategy: {
        type: String,
        required: true,
    },
    index: {
        type: String,
        enum: ['NIFTY', 'BANKNIFTY', 'FINNIFTY'],
        default: 'NIFTY',
    },
    position: {
        type: String,
        enum: ['BUY_CE', 'BUY_PE', 'SELL_CE', 'SELL_PE'],
        required: true,
    },
    strike: {
        type: String,
        required: true,
    },
    lots: {
        type: Number,
        default: 1,
    },
    qty: {
        type: Number,
        default: 25,
    },
    entryPrice: {
        type: Number,
        required: true,
    },
    entrySpot: {
        type: Number,
        default: 23690.0,
    },
    stopLoss: {
        type: Number,
        required: true,
    },
    target: {
        type: Number,
        required: true,
    },
    trailingEma: {
        type: Number,
    },
    ltp: {
        type: Number,
    },
    exitPrice: {
        type: Number,
    },
    status: {
        type: String,
        enum: ['Open (Live)', 'Target Hit', 'SL Hit', 'Trailed Exit', 'Cancelled', 'Closed'],
        default: 'Open (Live)',
    },
    netPnl: {
        type: Number,
        default: 0,
    },
    grossPnl: {
        type: Number,
        default: 0,
    },
    charges: {
        type: Number,
        default: 45,
    },
    gammaPnl: {
        type: Number,
        default: 0,
    },
    thetaPnl: {
        type: Number,
        default: 0,
    },
    rationale: {
        type: String,
        default: 'Mathematical entry confirmation',
    },
    executionMode: {
        type: String,
        enum: ['PAPER', 'LIVE'],
        default: 'PAPER',
    },
    productType: {
        type: String,
        enum: ['INTRADAY', 'CARRYFORWARD'],
        default: 'INTRADAY',
    },
    autoExitEnabled: {
        type: Boolean,
        default: true,
    },
    tradingsymbol: {
        type: String,
    },
    symboltoken: {
        type: String,
    },
    brokerOrderId: {
        type: String,
    },
    exitOrderId: {
        type: String,
    },
    dateStr: {
        type: String,
        index: true,
    },
    executionTime: {
        type: Date,
        default: Date.now,
        index: true,
    },
    exitTime: {
        type: Date,
    }
}, {
    timestamps: true,
});

module.exports = mongoose.model('Trade', tradeSchema);
