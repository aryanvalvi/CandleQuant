const express = require('express');
const router = express.Router();
const riskController = require('../controllers/riskController');
const { protect } = require('../middleware/authMiddleware');

router.get('/', protect, riskController.getRiskConfig);
router.put('/update', protect, riskController.updateRiskConfig);
router.post('/reset-killswitch', protect, riskController.resetKillSwitch);

module.exports = router;

