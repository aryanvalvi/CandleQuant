const express = require('express');
const router = express.Router();
const { 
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
    getPivotLevels 
} = require('../controllers/strategyController');

// Route to evaluate Strategy 1: OD Pattern
router.post('/od-pattern/test', testODPattern);

// Route to evaluate Strategy 2: ODR Pattern
router.post('/odr-pattern/test', testODRPattern);

// Route to evaluate Strategy 3: PPT Pattern
router.post('/ppt-pattern/test', testPPTPattern);

// Route to evaluate Strategy 4: Evening & Morning Star Pattern
router.post('/star-pattern/test', testStarPattern);

// Route to evaluate Strategy 5: Virgin CPR Reversal
router.post('/virgin-cpr/test', testVirginCPRReversal);

// Route to evaluate Strategy 6: RCR (Red Candle Retracement)
router.post('/rcr-pattern/test', testRCRPattern);

// Route to evaluate Strategy 7: GCR (Green Candle Retracement)
router.post('/gcr-pattern/test', testGCRPattern);

// Route to evaluate Strategy 8: Gap Rejection (Gap Up / Gap Down)
router.post('/gap-rejection/test', testGapRejectionPattern);

// Route to evaluate Strategy 9: CPR Breakout (CPR BO)
router.post('/cpr-breakout/test', testCPRBreakoutPattern);

// Route to evaluate Strategy 10: Gap Fill Breakout Pattern
router.post('/gap-fill-breakout/test', testGapFillBreakoutPattern);

// Route to evaluate Strategy 11: M Reversal Pattern
router.post('/m-reversal/test', testMReversalPattern);

// Route to evaluate Strategy 12: W Reversal Pattern
router.post('/w-reversal/test', testWReversalPattern);

// Route to evaluate Strategy 11 & 12 combined (MW Reversal)
router.post('/mw-reversal/test', testMWReversalPattern);

// Route to evaluate Strategy 13: RCBO Pattern (Red Candle Breakout)
router.post('/rcbo-pattern/test', testRCBOPattern);

// Route to evaluate Strategy 14: GCBO Pattern (Green Candle Breakdown)
router.post('/gcbo-pattern/test', testGCBOPattern);

// Master Scanner Route: Evaluates all 14 strategies simultaneously
router.post('/scan', scanMarket);

// Catalog Route: Lists all 14 strategies with metadata
router.get('/list', listStrategies);

// Dynamic Strategy Performance Route: Computes real win rates from database trades
router.get('/performance', require('../controllers/strategyController').getStrategyPerformance);

// Route to compute CPR and Pivot levels
router.get('/pivots', getPivotLevels);

// Strategy Configuration & Toggles
router.get('/config', require('../controllers/strategyController').getStrategyConfig);
router.put('/config', require('../controllers/strategyController').updateStrategyConfig);

module.exports = router;
