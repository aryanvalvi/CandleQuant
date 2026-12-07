const RiskConfig = require('../models/RiskConfig');
const { RiskEngine } = require('../engine/riskEngine');

function getRecommendedLots(capital, index) {
    if (index === 'BANKNIFTY' && capital < 25000) return 1; // Base 1 lot if testing
    if (capital < 25000) return 1;
    if (capital < 50000) return 2;
    if (capital < 100000) return 4;
    if (capital < 200000) return 7;
    if (capital < 400000) return 12;
    return 20;
}

exports.getRiskConfig = async (req, res) => {
    try {
        let config = await RiskConfig.findOne();
        if (!config) {
            config = await RiskConfig.create({
                accountEquity: 38683.75,
                baseCapital: 10000.00,
                peakEquity: 38683.75,
                dailyLossLimitPct: 3.5,
                weeklyLossLimitPct: 7.0,
                peakDrawdownThrottlePct: 18.0,
                maxLotsCeiling: 20,
                bankniftyCapitalBarrier: 25000,
                marketRegime: 'TRENDING',
                paperTradingMode: true,
            });
        }

        // Calculate current drawdown
        const peak = config.peakEquity || 38683.75;
        const current = config.accountEquity || 38683.75;
        const drawdownPct = peak > 0 ? ((peak - current) / peak) * 100 : 0;

        // Current lot recommendation from risk tiers
        const lotNifty = getRecommendedLots(current, 'NIFTY');
        const lotBank = getRecommendedLots(current, 'BANKNIFTY');
        const lotFin = getRecommendedLots(current, 'FINNIFTY');

        res.json({
            success: true,
            config: {
                ...config.toObject(),
                currentDrawdownPct: Number(drawdownPct.toFixed(2)),
                recommendedLots: {
                    NIFTY: lotNifty,
                    BANKNIFTY: lotBank,
                    FINNIFTY: lotFin,
                },
                riskTiers: [
                    { range: '₹10,000 - ₹24,999', lots: 1, note: 'Base capital safety tier' },
                    { range: '₹25,000 - ₹49,999', lots: 2, note: 'BANKNIFTY unlocked' },
                    { range: '₹50,000 - ₹99,999', lots: 4, note: 'Multi-index compounding' },
                    { range: '₹1,00,000 - ₹1,99,999', lots: 7, note: 'Institutional scaling' },
                    { range: '₹2,00,000 - ₹3,99,999', lots: 12, note: 'Kelly position sizing' },
                    { range: '₹4,00,000+', lots: 'Max 20', note: 'Strict ceiling cap' },
                ]
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.updateRiskConfig = async (req, res) => {
    try {
        const { 
            dailyLossLimitPct, 
            weeklyLossLimitPct, 
            peakDrawdownThrottlePct, 
            maxLotsCeiling, 
            paperTradingMode,
            dailyKillSwitchActive,
            weeklyKillSwitchActive,
            marketRegime,
            maxDailyTrades,
            maxDailyLossStreak
        } = req.body;

        let config = await RiskConfig.findOne();
        if (!config) {
            config = new RiskConfig();
        }

        if (dailyLossLimitPct !== undefined) config.dailyLossLimitPct = Number(dailyLossLimitPct);
        if (weeklyLossLimitPct !== undefined) config.weeklyLossLimitPct = Number(weeklyLossLimitPct);
        if (maxDailyTrades !== undefined) config.maxDailyTrades = Number(maxDailyTrades);
        if (maxDailyLossStreak !== undefined) config.maxDailyLossStreak = Number(maxDailyLossStreak);
        if (peakDrawdownThrottlePct !== undefined) config.peakDrawdownThrottlePct = Number(peakDrawdownThrottlePct);
        if (maxLotsCeiling !== undefined) config.maxLotsCeiling = Number(maxLotsCeiling);
        if (paperTradingMode !== undefined) config.paperTradingMode = paperTradingMode;
        if (dailyKillSwitchActive !== undefined) config.dailyKillSwitchActive = dailyKillSwitchActive;
        if (weeklyKillSwitchActive !== undefined) config.weeklyKillSwitchActive = weeklyKillSwitchActive;
        if (marketRegime !== undefined) config.marketRegime = marketRegime;

        await config.save();
        res.json({ success: true, message: 'Risk configuration updated.', config });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.resetKillSwitch = async (req, res) => {
    try {
        let config = await RiskConfig.findOne();
        if (config) {
            config.dailyKillSwitchActive = false;
            config.weeklyKillSwitchActive = false;
            config.consecutiveLossStreak = 0;
            await config.save();
        }
        res.json({ success: true, message: 'Kill switch successfully reset.' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
