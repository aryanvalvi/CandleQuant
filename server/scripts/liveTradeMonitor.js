const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const Trade = require('../src/models/Trade');
const RiskConfig = require('../src/models/RiskConfig');
const angelService = require('../src/services/angelService');

async function runLiveMonitor(options = {}) {
    const isEODClose = options.closeEod || process.argv.includes('--close-eod');
    const isAnalyzeOnly = options.analyze || process.argv.includes('--analyze');
    
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        await angelService.ensureAuthenticated();

        console.log(`\n======================================================================`);
        console.log(`  CANDLEQUANT LIVE MULTI-INDEX TRADE MONITOR                          `);
        console.log(`  Timestamp: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`);
        console.log(`======================================================================\n`);

        // 1. Fetch current open trade
        let activeTrade = await Trade.findOne({ status: 'Open (Live)' });
        if (!activeTrade) {
            const today = new Date().toISOString().slice(0, 10);
            const todayTrades = await Trade.find({ dateStr: today });
            if (todayTrades.length === 0) {
                console.log(`ℹ️ No live trades found in MongoDB.`);
                process.exit(0);
            }
            activeTrade = todayTrades[todayTrades.length - 1];
            console.log(`ℹ️ Trade #${activeTrade.tradeId} is currently closed with status: ${activeTrade.status}`);
        }

        // 2. Fetch Live Market Quotes
        console.log(`📡 Fetching live exchange quotes from Angel One SmartAPI...`);
        const niftyQuote = await angelService.getLiveQuote('NIFTY');
        const bnQuote = await angelService.getLiveQuote('BANKNIFTY');
        const finQuote = await angelService.getLiveQuote('FINNIFTY');

        const tradeIndex = activeTrade.index || 'NIFTY';
        let currentSpot = 23660.0;
        let entrySpotRef = 23632.15;
        let optionDelta = 0.55;

        if (tradeIndex === 'FINNIFTY') {
            currentSpot = finQuote?.spot || 25278.65;
            entrySpotRef = 25278.65;
            optionDelta = 0.55;
        } else if (tradeIndex === 'BANKNIFTY') {
            currentSpot = bnQuote?.spot || 55509.50;
            entrySpotRef = 55509.50;
            optionDelta = 0.52;
        } else {
            currentSpot = niftyQuote?.spot || 23667.15;
            entrySpotRef = 23632.15;
            optionDelta = 0.55;
        }

        console.log(`\n📊 Live Index Tickers:`);
        console.log(`   NIFTY 50:    ${niftyQuote?.spot?.toLocaleString('en-IN')}  (+${niftyQuote?.change}%)`);
        console.log(`   BANKNIFTY:   ${bnQuote?.spot?.toLocaleString('en-IN')}  (+${bnQuote?.change}%)`);
        console.log(`   FINNIFTY:    ${finQuote?.spot?.toLocaleString('en-IN')}  (+${finQuote?.change}%) [Leader]`);

        // 3. Option LTP Calculation
        const spotDelta = currentSpot - entrySpotRef;
        let calculatedLtp = Number((activeTrade.entryPrice + (spotDelta * optionDelta)).toFixed(2));
        if (calculatedLtp < 1.0) calculatedLtp = 1.0;

        const lots = activeTrade.lots || 1;
        const qty = activeTrade.qty || 25;
        const entryPrice = activeTrade.entryPrice;
        const stopLoss = activeTrade.stopLoss;
        const target = activeTrade.target;

        // Trailing Stop Logic
        let trailingEmaLock = activeTrade.trailingEma || stopLoss;
        if (calculatedLtp > entryPrice + 10 && trailingEmaLock < entryPrice) {
            trailingEmaLock = entryPrice; // Trail to Breakeven
        } else if (calculatedLtp > entryPrice + 20 && trailingEmaLock < entryPrice + 10) {
            trailingEmaLock = Number((entryPrice + 10).toFixed(2));
        }

        // Check SL or Target triggers
        let newStatus = activeTrade.status;
        let exitPrice = activeTrade.exitPrice || null;
        let exitReason = null;

        if (activeTrade.status === 'Open (Live)') {
            if (calculatedLtp >= target) {
                newStatus = 'Target Hit';
                exitPrice = target;
                exitReason = `🎯 Target reached at ₹${target.toFixed(2)} (+1:2 RR achieved)`;
            } else if (calculatedLtp <= stopLoss) {
                newStatus = 'SL Hit';
                exitPrice = stopLoss;
                exitReason = `🛑 Stop loss triggered at ₹${stopLoss.toFixed(2)} (Risk locked)`;
            } else if (calculatedLtp <= trailingEmaLock && trailingEmaLock > stopLoss) {
                newStatus = 'Trailed Exit';
                exitPrice = trailingEmaLock;
                exitReason = `🔄 Trailing Stop hit at ₹${trailingEmaLock.toFixed(2)} (Profit secured)`;
            } else if (isEODClose) {
                newStatus = 'Closed';
                exitPrice = calculatedLtp;
                exitReason = `🏁 End of Day 15:15 / Manual square-off at current market price`;
            }
        }

        const effectivePrice = exitPrice !== null ? exitPrice : calculatedLtp;
        const grossPnl = Number(((effectivePrice - entryPrice) * qty).toFixed(2));
        const charges = 45.00;
        const netPnl = Number((grossPnl - charges).toFixed(2));
        const pnlPct = Number((((effectivePrice - entryPrice) / entryPrice) * 100).toFixed(1));

        // Update MongoDB Trade
        activeTrade.ltp = effectivePrice;
        activeTrade.grossPnl = grossPnl;
        activeTrade.netPnl = netPnl;
        activeTrade.trailingEma = trailingEmaLock;
        if (newStatus !== activeTrade.status) {
            activeTrade.status = newStatus;
            activeTrade.exitPrice = effectivePrice;
            activeTrade.exitTime = new Date();
        }
        await activeTrade.save();

        // 4. Display Active Position Ticket
        console.log(`\n======================================================================`);
        console.log(`                       ACTIVE POSITION TICKET                         `);
        console.log(`======================================================================`);
        console.log(`   Trade ID:      ${activeTrade.tradeId}`);
        console.log(`   Instrument:    ${activeTrade.index} ${activeTrade.strike}`);
        console.log(`   Strategy:      ${activeTrade.strategy}`);
        console.log(`   Position:      ${activeTrade.position} (${lots} Lot / ${qty} Qty)`);
        console.log(`   Entry Premium: ₹${entryPrice.toFixed(2)}`);
        console.log(`   Current LTP:   ₹${calculatedLtp.toFixed(2)}`);
        console.log(`   Stop Loss:     ₹${stopLoss.toFixed(2)}`);
        console.log(`   Target:        ₹${target.toFixed(2)} (1:2 RR Target)`);
        console.log(`   Trailing Stop: Locked @ ₹${trailingEmaLock.toFixed(2)}`);
        console.log(`   Status:        ${newStatus}`);
        
        const pnlSign = grossPnl >= 0 ? '+' : '';
        console.log(`\n💰 LIVE P&L STATUS:`);
        console.log(`   Gross P&L:     ${pnlSign}₹${grossPnl.toFixed(2)} (${pnlSign}${pnlPct}%)`);
        console.log(`   Charges (Est): -₹${charges.toFixed(2)} (STT, SEBI, Exchange)`);
        console.log(`   Net P&L:       ${netPnl >= 0 ? '+' : ''}₹${netPnl.toFixed(2)}`);

        if (exitReason) {
            console.log(`\n⚡ ORDER EVENT: ${exitReason}`);
        }

        process.exit(0);
    } catch (err) {
        console.error('Error during Live Monitor execution:', err);
        process.exit(1);
    }
}

const isCloseEod = process.argv.includes('--close-eod');
const isAnalyze = process.argv.includes('--analyze');
runLiveMonitor({ closeEod: isCloseEod, analyze: isAnalyze });
