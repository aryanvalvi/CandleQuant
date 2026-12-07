const { evaluateODPattern } = require('../strategies/odPattern');
const { evaluateODRPattern } = require('../strategies/odrPattern');
const { evaluatePPTPattern } = require('../strategies/pptPattern');
const { evaluateStarPattern } = require('../strategies/starPattern');
const { evaluateVirginCPRReversal, isCPRVirgin } = require('../strategies/virginCprPattern');
const { evaluateRCRPattern, evaluateGCRPattern } = require('../strategies/candleRetracementPattern');
const { evaluateGapRejectionPattern } = require('../strategies/gapRejectionPattern');
const { evaluateCPRBreakoutPattern } = require('../strategies/cprBreakoutPattern');
const { evaluateGapFillBreakoutPattern } = require('../strategies/gapFillBreakoutPattern');
const { 
    evaluateMWReversalPattern,
    evaluateMReversalPattern,
    evaluateWReversalPattern 
} = require('../strategies/mwReversalPattern');
const {
    evaluateCandleBreakoutPattern,
    evaluateRCBOPattern,
    evaluateGCBOPattern
} = require('../strategies/rcboPattern');
const { scanAllStrategies } = require('../strategies/masterEngine');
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
 * Controller to test Strategy 2 (ODR Pattern) with provided candle data
 */
async function testODRPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` (array of opening 5m candles) and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateODRPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing ODR Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 3 (PPT Pattern)
 */
async function testPPTPattern(req, res) {
    try {
        const { candle, dailyOHLC, weeklyOHLC, monthlyOHLC, correlatedData, config } = req.body;

        if (!candle || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candle` (1st 5m candle) and `dailyOHLC` in request body.'
            });
        }

        const result = evaluatePPTPattern(
            candle,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            correlatedData || null,
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing PPT Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 4 (Evening & Morning Star Pattern)
 */
async function testStarPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` (array of opening 5m candles) and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateStarPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing Star Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 5 (Virgin CPR Reversal)
 */
async function testVirginCPRReversal(req, res) {
    try {
        const { candle, currentDayCPR, virginCPRs, config } = req.body;

        if (!candle || !currentDayCPR || !virginCPRs) {
            return res.status(400).json({
                success: false,
                error: 'Please provide `candle`, `currentDayCPR`, and `virginCPRs` in request body.'
            });
        }

        const result = evaluateVirginCPRReversal(
            candle,
            currentDayCPR,
            virginCPRs,
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing Virgin CPR Reversal:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 6 (RCR - Red Candle Retracement)
 */
async function testRCRPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Please provide `candles` array in request body.'
            });
        }

        const result = evaluateRCRPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing RCR Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 7 (GCR - Green Candle Retracement)
 */
async function testGCRPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Please provide `candles` array in request body.'
            });
        }

        const result = evaluateGCRPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing GCR Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 8 (Gap Up / Gap Down Rejection)
 */
async function testGapRejectionPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateGapRejectionPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing Gap Rejection Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 9 (CPR Breakout)
 */
async function testCPRBreakoutPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateCPRBreakoutPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing CPR Breakout Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 10 (Gap Fill Breakout Pattern)
 */
async function testGapFillBreakoutPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateGapFillBreakoutPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing Gap Fill Breakout Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 11 (M Reversal & W Reversal Pattern)
 */
async function testMWReversalPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateMWReversalPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing MW Reversal Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 11 (M Reversal Pattern)
 */
async function testMReversalPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateMReversalPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing M Reversal Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 12 (W Reversal Pattern)
 */
async function testWReversalPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateWReversalPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing W Reversal Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 13 (RCBO Pattern - Red Candle Breakout)
 */
async function testRCBOPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateRCBOPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing RCBO Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to test Strategy 13 (GCBO Pattern - Green Candle Breakdown)
 */
async function testGCBOPattern(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = evaluateGCBOPattern(
            candles,
            { dailyOHLC, weeklyOHLC, monthlyOHLC },
            config || {}
        );

        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        console.error('Error testing GCBO Pattern:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to scan all 14 strategies simultaneously
 */
async function scanMarket(req, res) {
    try {
        const { candles, dailyOHLC, weeklyOHLC, monthlyOHLC, historicalSessions, correlatedData, config } = req.body;

        if (!candles || !Array.isArray(candles) || candles.length === 0 || !dailyOHLC) {
            return res.status(400).json({
                success: false,
                error: 'Please provide both `candles` array and `dailyOHLC` in request body.'
            });
        }

        const result = scanAllStrategies({
            candles,
            dailyOHLC,
            weeklyOHLC,
            monthlyOHLC,
            historicalSessions,
            correlatedData,
            config: config || {}
        });

        return res.status(200).json(result);
    } catch (error) {
        console.error('Error scanning market strategies:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

/**
 * Controller to list all 14 available strategies with metadata
 */
async function listStrategies(req, res) {
    const strategyCatalog = [
        { id: 1, name: 'OD Pattern (Open Drive Breakout)', code: 'OD', timeframe: '5m', action: 'BUY_CE / BUY_PE' },
        { id: 2, name: 'ODR Pattern (Open Drive Rejection)', code: 'ODR', timeframe: '5m', action: 'BUY_PE / BUY_CE' },
        { id: 3, name: 'PPT Pattern (Pivot Pressure Trade)', code: 'PPT', timeframe: '5m', action: 'BUY_CE / BUY_PE' },
        { id: 4, name: 'Evening Star & Morning Star Pattern', code: 'STAR', timeframe: '5m', action: 'BUY_PE / BUY_CE' },
        { id: 5, name: 'Virgin CPR Reversal (VCPR)', code: 'VCPR', timeframe: '5m', action: 'BUY_CE / BUY_PE' },
        { id: 6, name: 'RCR (Red Candle Retracement)', code: 'RCR', timeframe: '5m', action: 'BUY_PE' },
        { id: 7, name: 'GCR (Green Candle Retracement)', code: 'GCR', timeframe: '5m', action: 'BUY_CE' },
        { id: 8, name: 'Gap Up & Gap Down Rejection (Gap Fill)', code: 'GAP_REJECTION', timeframe: '5m', action: 'BUY_PE / BUY_CE' },
        { id: 9, name: 'CPR Breakout (CPR BO)', code: 'CPR_BO', timeframe: '5m', action: 'BUY_CE / BUY_PE' },
        { id: 10, name: 'Gap Fill Breakout (Gap Down Rejection)', code: 'GAP_FILL_BO', timeframe: '5m', action: 'BUY_CE / BUY_PE' },
        { id: 11, name: 'M Reversal (Double Top)', code: 'M_REVERSAL', timeframe: '5m', action: 'BUY_PE' },
        { id: 12, name: 'W Reversal (Double Bottom)', code: 'W_REVERSAL', timeframe: '5m', action: 'BUY_CE' },
        { id: 13, name: 'RCBO (Red Candle Breakout)', code: 'RCBO', timeframe: '5m', action: 'BUY_CE' },
        { id: 14, name: 'GCBO (Green Candle Breakout / Breakdown)', code: 'GCBO', timeframe: '5m', action: 'BUY_PE' }
    ];

    return res.status(200).json({
        success: true,
        totalStrategies: strategyCatalog.length,
        strategies: strategyCatalog
    });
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

async function getStrategyPerformance(req, res) {
    try {
        const Trade = require('../models/Trade');
        const trades = await Trade.find({ status: { $ne: 'Open (Live)' } }).lean();

        const strategyCatalog = [
            { id: 1, name: 'OD Pattern (Open Drive Breakout)', code: 'OD', timeframe: '5m', tag: 'Breakout', action: 'BUY_CE / BUY_PE' },
            { id: 2, name: 'ODR Pattern (Open Drive Rejection)', code: 'ODR', timeframe: '5m', tag: 'Reversal', action: 'BUY_PE / BUY_CE' },
            { id: 3, name: 'PPT Pattern (Pivot Pressure Trade)', code: 'PPT', timeframe: '5m', tag: 'Retracement', action: 'BUY_CE / BUY_PE' },
            { id: 4, name: 'Evening Star & Morning Star Pattern', code: 'STAR', timeframe: '5m', tag: 'Reversal', action: 'BUY_PE / BUY_CE' },
            { id: 5, name: 'Virgin CPR Reversal (VCPR)', code: 'VCPR', timeframe: '5m', tag: 'Reversal', action: 'BUY_CE / BUY_PE' },
            { id: 6, name: 'RCR (Red Candle Retracement)', code: 'RCR', timeframe: '5m', tag: 'Retracement', action: 'BUY_PE' },
            { id: 7, name: 'GCR (Green Candle Retracement)', code: 'GCR', timeframe: '5m', tag: 'Retracement', action: 'BUY_CE' },
            { id: 8, name: 'Gap Up & Gap Down Rejection (Gap Fill)', code: 'GAP_REJECTION', timeframe: '5m', tag: 'Gap Trade', action: 'BUY_PE / BUY_CE' },
            { id: 9, name: 'CPR Breakout (CPR BO)', code: 'CPR_BO', timeframe: '5m', tag: 'Breakout', action: 'BUY_CE / BUY_PE' },
            { id: 10, name: 'Gap Fill Breakout (Gap Down Rejection)', code: 'GAP_FILL_BO', timeframe: '5m', tag: 'Gap Trade', action: 'BUY_CE / BUY_PE' },
            { id: 11, name: 'M Reversal (Double Top)', code: 'M_REVERSAL', timeframe: '5m', tag: 'Reversal', action: 'BUY_PE' },
            { id: 12, name: 'W Reversal (Double Bottom)', code: 'W_REVERSAL', timeframe: '5m', tag: 'Reversal', action: 'BUY_CE' },
            { id: 13, name: 'RCBO (Red Candle Breakout)', code: 'RCBO', timeframe: '5m', tag: 'Breakout', action: 'BUY_CE' },
            { id: 14, name: 'GCBO (Green Candle Breakout / Breakdown)', code: 'GCBO', timeframe: '5m', tag: 'Breakout', action: 'BUY_PE' }
        ];

        const performance = strategyCatalog.map(strat => {
            const stratTrades = trades.filter(t => t.strategy === strat.code);
            const total = stratTrades.length;
            const wins = stratTrades.filter(t => (t.netPnl || 0) > 0).length;
            const losses = stratTrades.filter(t => (t.netPnl || 0) <= 0).length;
            const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0;
            const netPnl = Number(stratTrades.reduce((sum, t) => sum + (t.netPnl || 0), 0).toFixed(2));
            const grossWin = stratTrades.filter(t => (t.netPnl || 0) > 0).reduce((sum, t) => sum + t.netPnl, 0);
            const grossLoss = Math.abs(stratTrades.filter(t => (t.netPnl || 0) < 0).reduce((sum, t) => sum + t.netPnl, 0));
            const profitFactor = grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 5.0 : 0;

            let rank = 'Tier 2';
            if (['RCBO', 'CPR_BO', 'PPT', 'GCR', 'STAR'].includes(strat.code)) rank = 'Top 5 Elite';

            return {
                ...strat,
                tradesCount: total,
                wins,
                losses,
                winRate,
                netPnl,
                profitFactor,
                rank,
            };
        });

        res.json({
            success: true,
            totalStrategies: performance.length,
            strategies: performance
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
}

const StrategyConfig = require('../models/StrategyConfig');

async function getStrategyConfig(req, res) {
    try {
        const config = await StrategyConfig.getOrCreateDefault();
        res.json({ success: true, config });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
}

async function updateStrategyConfig(req, res) {
    try {
        const { strategies, indices, autoTradingEnabled } = req.body;
        let config = await StrategyConfig.getOrCreateDefault();

        if (strategies) {
            const currentObj = config.strategies ? (config.strategies.toObject ? config.strategies.toObject() : config.strategies) : {};
            const updated = { ...currentObj, ...strategies };
            
            // Synchronize aliases so both short and long codes are identical
            if (strategies.VCPR !== undefined) updated.VIRGIN_CPR = strategies.VCPR;
            if (strategies.VIRGIN_CPR !== undefined) updated.VCPR = strategies.VIRGIN_CPR;
            if (strategies.GAP_FILL_BO !== undefined) updated.GAP_FILL = strategies.GAP_FILL_BO;
            if (strategies.GAP_FILL !== undefined) updated.GAP_FILL_BO = strategies.GAP_FILL;

            config.strategies = updated;
            config.markModified('strategies');
        }
        if (indices) {
            config.indices = { ...config.indices.toObject(), ...indices };
        }
        if (autoTradingEnabled !== undefined) {
            config.autoTradingEnabled = autoTradingEnabled;
        }

        await config.save();
        res.json({ success: true, message: 'Strategy configuration updated successfully.', config });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
}

module.exports = {
    testODPattern,
    testODRPattern,
    testPPTPattern,
    testStarPattern,
    testVirginCPRReversal,
    testRCRPattern,
    testGCRPattern,
    testGapRejectionPattern,
    testCPRBreakoutPattern,
    testGapFillBreakoutPattern,
    testMWReversalPattern,
    testMReversalPattern,
    testWReversalPattern,
    testRCBOPattern,
    testGCBOPattern,
    scanMarket,
    listStrategies,
    getStrategyPerformance,
    getPivotLevels,
    getStrategyConfig,
    updateStrategyConfig
};
