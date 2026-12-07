const MarketLevels = require('../models/MarketLevels');
const angelService = require('./angelService');
const { calculateCPR, calculateStandardPivots, buildAllKeyLevels } = require('../utils/pivots');

class MarketLevelsService {
    /**
     * Compute and persist key levels for a specific symbol and date in MongoDB
     */
    async calculateAndStoreLevels(symbol = 'NIFTY', dateStr = null) {
        const targetDate = dateStr || new Date().toISOString().slice(0, 10);

        try {
            await angelService.ensureAuthenticated();

            // Fetch daily candles to get yesterday's OHLC
            const dailyCandles = await angelService.getCandleData(symbol, 'ONE_DAY', '2026-10-20 09:15', `${targetDate} 15:30`);
            if (!dailyCandles || dailyCandles.length < 2) {
                console.warn(`[MarketLevels] Insufficient daily candles for ${symbol}`);
                return null;
            }

            // Filter out today's forming candle (if present) and take the most recent completed trading day
            const completedDays = dailyCandles.filter(c => String(c.time || '').slice(0, 10) < targetDate);
            if (completedDays.length === 0) {
                console.warn(`[MarketLevels] No completed prior daily candles found for ${symbol} before ${targetDate}`);
                return null;
            }

            const yesterdayOHLC = completedDays[completedDays.length - 1];
            const high = Number(yesterdayOHLC.high);
            const low = Number(yesterdayOHLC.low);
            const close = Number(yesterdayOHLC.close);
            const open = Number(yesterdayOHLC.open);

            // 1. CPR Calculations
            const cpr = calculateCPR(high, low, close);

            // 2. Standard Floor Pivots
            const standardPivots = calculateStandardPivots(high, low, close);

            // 3. Weekly Pivots (approx from last 5 completed daily candles)
            let weeklyOHLC = null;
            let weeklyCPR = null;
            let weeklyPivots = null;

            if (completedDays.length >= 6) {
                const priorWeekCandles = completedDays.slice(-6, -1);
                const wHigh = Math.max(...priorWeekCandles.map(c => c.high));
                const wLow = Math.min(...priorWeekCandles.map(c => c.low));
                const wClose = priorWeekCandles[priorWeekCandles.length - 1].close;
                weeklyOHLC = { high: wHigh, low: wLow, close: wClose };

                const wCprObj = calculateCPR(wHigh, wLow, wClose);
                const wPivotsObj = calculateStandardPivots(wHigh, wLow, wClose);

                weeklyCPR = {
                    pivot: wCprObj.pivot,
                    tc: wCprObj.tc,
                    bc: wCprObj.bc,
                };
                weeklyPivots = {
                    pwh: wHigh,
                    pwl: wLow,
                    pwc: wClose,
                    pivot: wCprObj.pivot,
                    tc: wCprObj.tc,
                    bc: wCprObj.bc,
                    r1: wPivotsObj.r1,
                    s1: wPivotsObj.s1,
                };
            }

            // 4. Build comprehensive levels list
            const allLevels = buildAllKeyLevels({
                dailyOHLC: { high, low, close },
                weeklyOHLC
            });

            // 5. Upsert into MongoDB
            const record = await MarketLevels.findOneAndUpdate(
                { symbol: symbol.toUpperCase(), dateStr: targetDate },
                {
                    $set: {
                        symbol: symbol.toUpperCase(),
                        dateStr: targetDate,
                        yesterdayOHLC: { open, high, low, close, date: yesterdayOHLC.time },
                        pdh: high,
                        pdl: low,
                        pdc: close,
                        cpr,
                        standardPivots,
                        weeklyPivots,
                        allLevels,
                    }
                },
                { upsert: true, new: true, setDefaultsOnInsert: true }
            );

            console.log(`✅ [MarketLevels] Pre-calculated & Saved to DB for ${symbol} on ${targetDate}:`);
            console.log(`   CPR: TC=${cpr.tc} | Pivot=${cpr.pivot} | BC=${cpr.bc} (${cpr.type})`);
            console.log(`   Pivots: R1=${standardPivots.r1} | S1=${standardPivots.s1} | PDH=${high} | PDL=${low}`);

            return record;
        } catch (error) {
            console.error(`[MarketLevels] Failed to calculate levels for ${symbol}:`, error.message);
            return null;
        }
    }

    /**
     * Pre-calculate & persist levels for ALL active indices for today
     */
    async ensureAllIndicesLevelsForToday() {
        const todayStr = new Date().toISOString().slice(0, 10);
        const symbols = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'];
        const results = {};

        for (const sym of symbols) {
            // Check if already in DB
            let record = await MarketLevels.findOne({ symbol: sym, dateStr: todayStr }).lean();
            if (!record) {
                record = await this.calculateAndStoreLevels(sym, todayStr);
            }
            if (record) {
                results[sym] = record;
            }
        }
        return results;
    }

    /**
     * Retrieve stored levels for a symbol and date
     */
    async getLevels(symbol = 'NIFTY', dateStr = null) {
        const targetDate = dateStr || new Date().toISOString().slice(0, 10);
        let record = await MarketLevels.findOne({ symbol: symbol.toUpperCase(), dateStr: targetDate }).lean();
        if (!record) {
            record = await this.calculateAndStoreLevels(symbol, targetDate);
        }
        return record;
    }
}

module.exports = new MarketLevelsService();

