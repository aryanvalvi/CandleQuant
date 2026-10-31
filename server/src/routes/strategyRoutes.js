const express = require('express');
const router = express.Router();
const { testODPattern, getPivotLevels } = require('../controllers/strategyController');

// Route to evaluate Strategy 1: OD Pattern
router.post('/od-pattern/test', testODPattern);

// Route to compute CPR and Pivot levels
router.get('/pivots', getPivotLevels);

module.exports = router;
