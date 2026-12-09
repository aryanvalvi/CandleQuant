const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');
const { protect } = require('../middleware/authMiddleware');

router.get('/overview', protect, dashboardController.getDashboardOverview);
router.get('/tickers', dashboardController.getLiveTickers);
router.get('/live-chart', dashboardController.getLiveChartData);
router.get('/market-levels', dashboardController.getMarketLevels);
router.get('/real-account', protect, dashboardController.getRealBrokerAccount);
router.put('/execution-mode', protect, dashboardController.setExecutionMode);
router.post('/emergency-exit', protect, dashboardController.emergencyExitPosition);
router.post('/adjust-sl', protect, dashboardController.adjustStopLoss);
router.post('/update-order', protect, dashboardController.adjustStopLoss);
router.post('/sync-positions', protect, dashboardController.syncPositions);

module.exports = router;

