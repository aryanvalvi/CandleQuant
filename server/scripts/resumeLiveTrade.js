const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const Trade = require('../src/models/Trade');
const RiskConfig = require('../src/models/RiskConfig');

async function setLive() {
    await mongoose.connect(process.env.MONGODB_URI);
    await Trade.updateOne({ tradeId: '#001' }, {
        status: 'Open (Live)',
        exitPrice: null,
        exitTime: null,
        ltp: 145.20,
        grossPnl: -32.50,
        netPnl: -77.50
    });
    await RiskConfig.updateOne({}, {
        accountEquity: 10000.00,
        baseCapital: 10000.00,
        peakEquity: 10000.00,
        paperTradingMode: true
    });
    console.log('✅ Trade #001 actively restored to Open (Live) for real-time tracking!');
    process.exit(0);
}
setLive();

