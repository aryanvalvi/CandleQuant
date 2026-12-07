const express = require('express');
const router = express.Router();
const backtestController = require('../controllers/backtestController');
const { protect } = require('../middleware/authMiddleware');

router.get('/audit-summary', protect, backtestController.getAuditSummary);
router.get('/strategies', protect, backtestController.getStrategies);
router.post('/run-visual', protect, backtestController.runBacktest);

module.exports = router;

