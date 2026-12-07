const mongoose = require('mongoose');

const marketLevelsSchema = new mongoose.Schema({
    symbol: {
        type: String,
        required: true,
        enum: ['NIFTY', 'BANKNIFTY', 'FINNIFTY'],
        index: true,
    },
    dateStr: {
        type: String,
        required: true,
        index: true, // "YYYY-MM-DD"
    },
    yesterdayOHLC: {
        open: Number,
        high: Number,
        low: Number,
        close: Number,
        date: String,
    },
    pdh: Number,
    pdl: Number,
    pdc: Number,
    cpr: {
        pivot: Number,
        tc: Number,
        bc: Number,
        topBoundary: Number,
        bottomBoundary: Number,
        width: Number,
        type: {
            type: String,
            enum: ['NARROW', 'AVERAGE', 'WIDE'],
            default: 'AVERAGE',
        }
    },
    standardPivots: {
        pivot: Number,
        r1: Number,
        r2: Number,
        r3: Number,
        r4: Number,
        s1: Number,
        s2: Number,
        s3: Number,
        s4: Number,
    },
    weeklyPivots: {
        pwh: Number,
        pwl: Number,
        pwc: Number,
        pivot: Number,
        tc: Number,
        bc: Number,
        r1: Number,
        s1: Number,
    },
    allLevels: [{
        price: Number,
        name: String,
        category: String, // 'CPR', 'PIVOT_R', 'PIVOT_S', 'PDH', 'PDL', 'PDC'
        timeframe: String, // 'DAILY', 'WEEKLY', 'MONTHLY'
    }]
}, {
    timestamps: true,
});

marketLevelsSchema.index({ symbol: 1, dateStr: 1 }, { unique: true });

module.exports = mongoose.model('MarketLevels', marketLevelsSchema);

