require('dotenv').config();
const angelService = require('./src/services/angelService');
const { evaluateODPattern } = require('./src/strategies/odPattern');
const { calculateCPR, calculateStandardPivots, buildAllKeyLevels } = require('./src/utils/pivots');

async function testLiveMarket(symbol = 'NIFTY') {
    console.log(`====================================================`);
    console.log(`TESTING STRATEGY 1 (OD PATTERN) ON LIVE MARKET: ${symbol}`);
    console.log(`====================================================\n`);

    if (!process.env.ANGEL_CLIENT_CODE || !process.env.ANGEL_PIN) {
        console.error('❌ Error: ANGEL_CLIENT_CODE or ANGEL_PIN is missing in server/.env');
        console.log('👉 Please open server/.env and fill in your Client ID and MPIN to connect to live market.');
        return;
    }

    try {
        console.log('🔐 Authenticating with Angel One SmartAPI...');
        const auth = await angelService.login();
        if (!auth || !auth.success) {
            console.error('❌ Authentication failed:', auth?.message || auth?.error);
            return;
        }

        console.log('✅ Connected to Angel One successfully!\n');

        // Get today's and yesterday's date strings
        const now = new Date();
        const formatDate = (d) => {
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        };

        const todayStr = formatDate(now);
        
        // Calculate a 7-day lookback for daily candles to get yesterday's OHLC
        const pastDate = new Date();
        pastDate.setDate(pastDate.getDate() - 10);
        const pastStr = formatDate(pastDate);

        console.log(`📊 Fetching Daily OHLC candles for ${symbol}...`);
        const dailyCandles = await angelService.getCandleData(
            symbol,
            'ONE_DAY',
            `${pastStr} 09:15`,
            `${todayStr} 15:30`
        );

        if (!dailyCandles || dailyCandles.length < 2) {
            console.error('❌ Could not retrieve sufficient daily candles from Angel One.');
            return;
        }

        // The candle before today is yesterday's OHLC
        const yesterdayCandle = dailyCandles[dailyCandles.length - 2];
        console.log(`\n📅 Yesterday's Actual Daily OHLC (${symbol}):`);
        console.log(`   High (PDH): ${yesterdayCandle.high}`);
        console.log(`   Low  (PDL): ${yesterdayCandle.low}`);
        console.log(`   Close(PDC): ${yesterdayCandle.close}`);

        // Compute CPR and Pivots for Today
        const cpr = calculateCPR(yesterdayCandle.high, yesterdayCandle.low, yesterdayCandle.close);
        const pivots = calculateStandardPivots(yesterdayCandle.high, yesterdayCandle.low, yesterdayCandle.close);
        console.log(`\n📐 Today's Calculated Levels:`);
        console.log(`   CPR: TC=${cpr.tc} | Pivot=${cpr.pivot} | BC=${cpr.bc} (${cpr.type} CPR)`);
        console.log(`   Resistances: R1=${pivots.r1} | R2=${pivots.r2} | R3=${pivots.r3}`);
        console.log(`   Supports:    S1=${pivots.s1} | S2=${pivots.s2} | S3=${pivots.s3}`);

        // Fetch Today's 5-Minute Candles (specifically the first candle: 09:15 - 09:20)
        console.log(`\n🕯️ Fetching Today's 5-minute candles (${todayStr})...`);
        const fiveMinCandles = await angelService.getCandleData(
            symbol,
            'FIVE_MINUTE',
            `${todayStr} 09:15`,
            `${todayStr} 15:30`
        );

        if (!fiveMinCandles || fiveMinCandles.length === 0) {
            console.log('⚠️ No 5-minute candles found for today yet.');
            return;
        }

        const firstCandle = fiveMinCandles[0];
        console.log(`\n⏱️ Today's 1st 5-Minute Candle (09:15 - 09:20 AM):`);
        console.log(`   Open:  ${firstCandle.open}`);
        console.log(`   High:  ${firstCandle.high}`);
        console.log(`   Low:   ${firstCandle.low}`);
        console.log(`   Close: ${firstCandle.close}`);
        console.log(`   Color: ${firstCandle.close >= firstCandle.open ? '🟢 GREEN' : '🔴 RED'}`);

        // Run Strategy 1: OD Pattern
        console.log('\n====================================================');
        console.log('🎯 EVALUATING STRATEGY 1 (OD PATTERN) ON REAL DATA');
        console.log('====================================================');

        const result = evaluateODPattern(
            firstCandle,
            { dailyOHLC: yesterdayCandle },
            { minRiskReward: 2.0, clusterBuffer: symbol === 'BANKNIFTY' ? 30 : 10, symbol }
        );

        console.log(`Strategy:   ${result.strategy}`);
        console.log(`Triggered:  ${result.triggered ? '✅ YES' : '❌ NO'}`);
        console.log(`Status:     ${result.status}`);
        if (result.direction) {
            console.log(`Direction:  ${result.direction} (${result.action})`);
            console.log(`Entry:      ${result.entryPrice}`);
            console.log(`Stop Loss:  ${result.stopLoss} (${result.slType})`);
            console.log(`Target:     ${result.target} (${result.targetType})`);
            console.log(`Risk:       ${result.riskPoints} pts`);
            console.log(`Reward:     ${result.rewardPoints} pts`);
            console.log(`R:R Ratio:  ${result.riskRewardRatio}:1`);
        }
        console.log('\nDetailed Reasons:');
        result.reasons.forEach(r => console.log(` • ${r}`));
        console.log('====================================================\n');

    } catch (err) {
        console.error('❌ Live test error:', err.message);
    }
}

// Default run on NIFTY (can also pass BANKNIFTY)
const symbolArg = process.argv[2] || 'NIFTY';
testLiveMarket(symbolArg);
