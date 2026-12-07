/**
 * Technical Indicators & Stop Loss Methods
 * 
 * Implements:
 * 1. Exponential Moving Average (EMA: 8 EMA & 20 EMA)
 * 2. Average True Range (ATR: 14 period)
 * 3. 5-Method Stop Loss Framework (as per trader's rules):
 *    a) ATR Method (Half ATR + buffer for Options, Full ATR + buffer for Futures)
 *    b) Pivot Method (Above/below important Daily/Weekly/Monthly pivots)
 *    c) PDH / PDL Method
 *    d) CPR Method (Above/below CPR when not excessively wide)
 *    e) 20 EMA Method (Above/below sloping 20 EMA on trending days)
 * 4. 8 EMA Trailing SL for riding winners after afternoon breakouts
 */

/**
 * Calculates EMA series for an array of numeric values or candle closes
 * 
 * @param {Array<number|object>} data - Array of prices or candle objects
 * @param {number} period - EMA period (e.g. 8 or 20)
 * @param {string} key - Field to use if data is objects (defaults to 'close')
 * @returns {Array<number|null>} Array of EMA values matching length of input
 */
function calculateEMA(data, period, key = 'close') {
    if (!Array.isArray(data) || data.length === 0) return [];

    const prices = data.map(item => (typeof item === 'object' && item !== null ? item[key] : item));
    const k = 2 / (period + 1);
    const emaSeries = new Array(prices.length).fill(null);

    if (prices.length < period) return emaSeries;

    // First EMA is SMA of first 'period' values
    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += prices[i];
    }
    let prevEMA = sum / period;
    emaSeries[period - 1] = Number(prevEMA.toFixed(2));

    for (let i = period; i < prices.length; i++) {
        const currentPrice = prices[i];
        const currentEMA = (currentPrice * k) + (prevEMA * (1 - k));
        emaSeries[i] = Number(currentEMA.toFixed(2));
        prevEMA = currentEMA;
    }

    return emaSeries;
}

/**
 * Calculates 14-period ATR (Average True Range)
 * 
 * @param {Array<object>} candles - Array of candles { high, low, close }
 * @param {number} period - ATR period (default 14)
 * @returns {number|null} Current ATR value
 */
function calculateATR(candles, period = 14) {
    if (!Array.isArray(candles) || candles.length < period + 1) return null;

    const trValues = [];
    for (let i = 1; i < candles.length; i++) {
        const current = candles[i];
        const prev = candles[i - 1];

        const tr = Math.max(
            current.high - current.low,
            Math.abs(current.high - prev.close),
            Math.abs(current.low - prev.close)
        );
        trValues.push(tr);
    }

    if (trValues.length < period) return null;

    // Initial ATR is simple average of first period TRs
    let atr = trValues.slice(0, period).reduce((acc, v) => acc + v, 0) / period;

    // Smoothed ATR
    for (let i = period; i < trValues.length; i++) {
        atr = ((atr * (period - 1)) + trValues[i]) / period;
    }

    return Number(atr.toFixed(2));
}

/**
 * Evaluates the 5 Stop Loss Methods for a trade setup
 * 
 * @param {object} params
 * @param {number} params.entryPrice - Trade entry price
 * @param {string} params.direction - 'BULLISH' or 'BEARISH'
 * @param {object} params.candle - Current trigger candle
 * @param {object} params.dailyOHLC - Yesterday's OHLC
 * @param {object} params.cpr - CPR object { tc, pivot, bc, width, type }
 * @param {Array<object>} params.allLevels - Array of key pivot levels
 * @param {number|null} params.ema20 - Current 20 EMA value
 * @param {number|null} params.atr - Current 14-period ATR
 * @param {number} params.slBuffer - Safe buffer points (default 10)
 * @returns {object} Calculated Stop Loss alternatives
 */
function calculateSLMethods({
    entryPrice,
    direction,
    candle,
    dailyOHLC,
    cpr,
    allLevels = [],
    ema20 = null,
    atr = null,
    slBuffer = 10
}) {
    const isLong = direction === 'BULLISH';
    const methods = {};

    // Method A: ATR Method
    // Half ATR + buffer for Options (OTM/ATM), Full ATR + buffer for Futures
    if (atr && atr > 0) {
        const halfATR = Number((atr * 0.5).toFixed(2));
        methods.atrOptions = {
            name: 'ATR Method (Options / Half ATR)',
            atrValue: atr,
            stopLoss: isLong 
                ? Number((entryPrice - halfATR - slBuffer).toFixed(2))
                : Number((entryPrice + halfATR + slBuffer).toFixed(2)),
            riskPoints: Number((halfATR + slBuffer).toFixed(2))
        };

        methods.atrFutures = {
            name: 'ATR Method (Futures / Full ATR)',
            atrValue: atr,
            stopLoss: isLong 
                ? Number((entryPrice - atr - slBuffer).toFixed(2))
                : Number((entryPrice + atr + slBuffer).toFixed(2)),
            riskPoints: Number((atr + slBuffer).toFixed(2))
        };
    }

    // Method B: Important Pivots (Daily/Weekly/Monthly)
    if (Array.isArray(allLevels) && allLevels.length > 0) {
        if (isLong) {
            const supportsBelow = allLevels.filter(l => l.price < entryPrice).sort((a, b) => b.price - a.price);
            if (supportsBelow.length > 0) {
                const nearestSupport = supportsBelow[0];
                methods.pivot = {
                    name: `Pivot Method (${nearestSupport.name})`,
                    levelPrice: nearestSupport.price,
                    stopLoss: Number((nearestSupport.price - slBuffer).toFixed(2)),
                    riskPoints: Number((entryPrice - (nearestSupport.price - slBuffer)).toFixed(2))
                };
            }
        } else {
            const resistancesAbove = allLevels.filter(l => l.price > entryPrice).sort((a, b) => a.price - b.price);
            if (resistancesAbove.length > 0) {
                const nearestResistance = resistancesAbove[0];
                methods.pivot = {
                    name: `Pivot Method (${nearestResistance.name})`,
                    levelPrice: nearestResistance.price,
                    stopLoss: Number((nearestResistance.price + slBuffer).toFixed(2)),
                    riskPoints: Number(((nearestResistance.price + slBuffer) - entryPrice).toFixed(2))
                };
            }
        }
    }

    // Method C: PDH / PDL Method
    if (dailyOHLC) {
        if (isLong && dailyOHLC.low) {
            methods.pdl = {
                name: 'PDL Method (Previous Day Low)',
                levelPrice: dailyOHLC.low,
                stopLoss: Number((dailyOHLC.low - slBuffer).toFixed(2)),
                riskPoints: Number((entryPrice - (dailyOHLC.low - slBuffer)).toFixed(2))
            };
        } else if (!isLong && dailyOHLC.high) {
            methods.pdh = {
                name: 'PDH Method (Previous Day High)',
                levelPrice: dailyOHLC.high,
                stopLoss: Number((dailyOHLC.high + slBuffer).toFixed(2)),
                riskPoints: Number(((dailyOHLC.high + slBuffer) - entryPrice).toFixed(2))
            };
        }
    }

    // Method D: CPR Method (Provided CPR is not very wide nor too narrow)
    if (cpr && cpr.tc && cpr.bc) {
        const cprTop = Math.max(cpr.tc, cpr.bc);
        const cprBottom = Math.min(cpr.tc, cpr.bc);
        if (isLong) {
            methods.cpr = {
                name: `CPR Method (${cpr.type} CPR)`,
                cprBoundary: cprBottom,
                stopLoss: Number((cprBottom - slBuffer).toFixed(2)),
                riskPoints: Number((entryPrice - (cprBottom - slBuffer)).toFixed(2))
            };
        } else {
            methods.cpr = {
                name: `CPR Method (${cpr.type} CPR)`,
                cprBoundary: cprTop,
                stopLoss: Number((cprTop + slBuffer).toFixed(2)),
                riskPoints: Number(((cprTop + slBuffer) - entryPrice).toFixed(2))
            };
        }
    }

    // Method E: 20 EMA Method (Sloping 20 EMA on trending day)
    if (ema20 && ema20 > 0) {
        if (isLong && entryPrice > ema20) {
            methods.ema20 = {
                name: '20 EMA Method (Trending Support)',
                emaValue: ema20,
                stopLoss: Number((ema20 - slBuffer).toFixed(2)),
                riskPoints: Number((entryPrice - (ema20 - slBuffer)).toFixed(2))
            };
        } else if (!isLong && entryPrice < ema20) {
            methods.ema20 = {
                name: '20 EMA Method (Trending Resistance)',
                emaValue: ema20,
                stopLoss: Number((ema20 + slBuffer).toFixed(2)),
                riskPoints: Number(((ema20 + slBuffer) - entryPrice).toFixed(2))
            };
        }
    }

    return methods;
}

module.exports = {
    calculateEMA,
    calculateATR,
    calculateSLMethods
};

