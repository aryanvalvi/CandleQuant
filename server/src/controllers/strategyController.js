const { evaluateODPattern } = require('../strategies/odPattern');
const { calculateCPR, calculateStandardPivots, buildAllKeyLevels } = require('../utils/pivots');
const angelService = require('../services/angelService');

/**
 * Controller to test Strategy 1 (OD Pattern) with provided candle data
 */
async function testODPattern(req, res) {
    try {
        const { candle, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candle || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candle` (1st 5m candle) and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateODPattern(
            candle,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing OD Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Get CPR and Pivot points for any given OHLC data
 */
async function getPivotLevels(req, res) {
    try {
        const { high, low, close } = req.query;

        if (!high || !low || !close) {
            return res.status(400).json({
                success: false,
                error: 'Query parameters `high`, `low`, and `close` are required.'
            });
        }

        const h = parseFloat(high);
        const l = parseFloat(low);
        const c = parseFloat(close);

        const cpr = calculateCPR(h, l, c);
        const standardPivots = calculateStandardPivots(h, l, c);
        const allLevels = buildAllKeyLevels({ dailyOHLC: { high: h, low: l, close: c } });

        return res.status(200).json({
            success: true,
            cpr,
            standardPivots,
            allLevels
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

module.exports = {
    testODPattern,
    getPivotLevels
};
