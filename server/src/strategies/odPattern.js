

const {
    buildAllKeyLevels,
    findResistancesAbove,
    findSupportsBelow,
    findConfluenceLevels
} = require('../utils/pivots');


function evaluateODPattern(candle, keyData, config = {}) {
    const {
        minRiskReward = 2.0,
        clusterBuffer = 10,
        symbol = 'NIFTY'
    } = config;

    const { dailyOHLC, weeklyOHLC, monthlyOHLC } = keyData;

    if (!dailyOHLC || !dailyOHLC.high || !dailyOHLC.low || !dailyOHLC.close) {
        return {
            strategy: 'OD_PATTERN',
            symbol,
            triggered: false,
            error: 'Missing daily OHLC data for PDH, PDL, and CPR calculations'
        };
    }

    const pdh = Number(dailyOHLC.high.toFixed(2));
    const pdl = Number(dailyOHLC.low.toFixed(2));
    const entryPrice = Number(candle.close.toFixed(2));

    // Aggregate all key pivot and CPR levels
    const allLevels = buildAllKeyLevels({ dailyOHLC, weeklyOHLC, monthlyOHLC });

    const isGreenCandle = candle.close > candle.open;
    const isRedCandle = candle.close < candle.open;
    const closedAbovePDH = candle.close > pdh;
    const closedBelowPDL = candle.close < pdl;

    // ----------------------------------------------------
    // CASE 1: BULLISH OD PATTERN
    // ----------------------------------------------------
    if (closedAbovePDH && isGreenCandle) {
        const reasons = [];
        reasons.push(`1st 5-min candle closed at ${entryPrice}, above PDH (${pdh}).`);
        reasons.push(`Candle is Green (Open: ${candle.open}, Close: ${candle.close}).`);

        // Identify Support for Stop Loss:
        // Candidate 1: PDH (The breakout level - primary role reversal support)
        // Candidate 2: Candle Low
        // Candidate 3: Check for nearby confluence (Pivot/CPR within clusterBuffer of PDH or Candle Low)
        const primaryRefPrice = Math.min(pdh, candle.low);
        const confluenceLevels = findConfluenceLevels(allLevels, primaryRefPrice, clusterBuffer)
            .filter(lvl => lvl.price <= entryPrice); // must be below entry

        let stopLoss = primaryRefPrice;
        let slType = 'PDH / CANDLE_LOW';

        if (confluenceLevels.length > 0) {
            // Pick the lowest safe confluence level within the buffer for a secure stop
            const strongestConfluence = confluenceLevels.reduce((prev, curr) => (curr.price < prev.price ? curr : prev));
            stopLoss = strongestConfluence.price;
            slType = `CONFLUENCE (${strongestConfluence.name})`;
            reasons.push(`Confluence support found at ${stopLoss} (${strongestConfluence.name}) within ${clusterBuffer} pts buffer.`);
        } else {
            reasons.push(`Primary Support set at ${stopLoss} (PDH: ${pdh}, Candle Low: ${candle.low}).`);
        }

        const riskPoints = Number((entryPrice - stopLoss).toFixed(2));

        if (riskPoints <= 0) {
            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BULLISH',
                triggered: false,
                status: 'INVALID_SL',
                message: 'Calculated Stop Loss is at or above Entry Price',
                reasons
            };
        }

        // Identify Target / Nearest Resistance above entry
        const resistancesAbove = findResistancesAbove(allLevels, entryPrice);

        if (resistancesAbove.length === 0) {
            // Blue sky zone / No immediate pivot resistance
            reasons.push('No immediate pivot resistance above. Target can be scaled by 2:1 R:R.');
            const target = Number((entryPrice + (riskPoints * minRiskReward)).toFixed(2));
            const rewardPoints = Number((target - entryPrice).toFixed(2));

            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BULLISH',
                action: 'BUY_CE',
                triggered: true,
                status: 'PASSED',
                entryPrice,
                stopLoss,
                target,
                riskPoints,
                rewardPoints,
                riskRewardRatio: minRiskReward,
                slType,
                targetType: 'OPEN_AIR_2R',
                allSupportLevels: findSupportsBelow(allLevels, entryPrice),
                allResistanceLevels: resistancesAbove,
                reasons
            };
        }

        const nearestResistance = resistancesAbove[0];
        const target = nearestResistance.price;
        const rewardPoints = Number((target - entryPrice).toFixed(2));
        const riskRewardRatio = Number((rewardPoints / riskPoints).toFixed(2));

        reasons.push(`Nearest Resistance detected at ${target} (${nearestResistance.name}).`);
        reasons.push(`Reward: ${rewardPoints} pts | Risk: ${riskPoints} pts | R:R: ${riskRewardRatio}:1.`);

        // Risk-to-Reward Gate
        const meetsMinRR = riskRewardRatio >= minRiskReward;

        if (!meetsMinRR) {
            reasons.push(`Trade rejected: R:R ratio (${riskRewardRatio}:1) is below required ${minRiskReward}:1. Resistance is too close.`);
            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BULLISH',
                triggered: false,
                status: 'REJECTED_LOW_RR',
                entryPrice,
                stopLoss,
                target,
                riskPoints,
                rewardPoints,
                riskRewardRatio,
                slType,
                targetType: nearestResistance.name,
                reasons
            };
        }

        reasons.push(`Strategy 1 (Bullish OD) fulfilled with >= ${minRiskReward}:1 Risk:Reward!`);

        return {
            strategy: 'OD_PATTERN',
            symbol,
            direction: 'BULLISH',
            action: 'BUY_CE',
            triggered: true,
            status: 'PASSED',
            entryPrice,
            stopLoss,
            target,
            riskPoints,
            rewardPoints,
            riskRewardRatio,
            slType,
            targetType: nearestResistance.name,
            allSupportLevels: findSupportsBelow(allLevels, entryPrice),
            allResistanceLevels: resistancesAbove,
            reasons
        };
    }

    // ----------------------------------------------------
    // CASE 2: BEARISH OD PATTERN
    // ----------------------------------------------------
    if (closedBelowPDL && isRedCandle) {
        const reasons = [];
        reasons.push(`1st 5-min candle closed at ${entryPrice}, below PDL (${pdl}).`);
        reasons.push(`Candle is Red (Open: ${candle.open}, Close: ${candle.close}).`);

        // Identify Resistance for Stop Loss:
        // Candidate 1: PDL (The breakdown level - primary role reversal resistance)
        // Candidate 2: Candle High
        // Candidate 3: Nearby Pivot/CPR within clusterBuffer
        const primaryRefPrice = Math.max(pdl, candle.high);
        const confluenceLevels = findConfluenceLevels(allLevels, primaryRefPrice, clusterBuffer)
            .filter(lvl => lvl.price >= entryPrice); // must be above entry

        let stopLoss = primaryRefPrice;
        let slType = 'PDL / CANDLE_HIGH';

        if (confluenceLevels.length > 0) {
            // Pick highest safe confluence level within buffer
            const strongestConfluence = confluenceLevels.reduce((prev, curr) => (curr.price > prev.price ? curr : prev));
            stopLoss = strongestConfluence.price;
            slType = `CONFLUENCE (${strongestConfluence.name})`;
            reasons.push(`Confluence resistance found at ${stopLoss} (${strongestConfluence.name}) within ${clusterBuffer} pts buffer.`);
        } else {
            reasons.push(`Primary Resistance set at ${stopLoss} (PDL: ${pdl}, Candle High: ${candle.high}).`);
        }

        const riskPoints = Number((stopLoss - entryPrice).toFixed(2));

        if (riskPoints <= 0) {
            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BEARISH',
                triggered: false,
                status: 'INVALID_SL',
                message: 'Calculated Stop Loss is at or below Entry Price',
                reasons
            };
        }

        // Identify Target / Nearest Support below entry
        const supportsBelow = findSupportsBelow(allLevels, entryPrice);

        if (supportsBelow.length === 0) {
            reasons.push('No immediate pivot support below. Target can be scaled by 2:1 R:R.');
            const target = Number((entryPrice - (riskPoints * minRiskReward)).toFixed(2));
            const rewardPoints = Number((entryPrice - target).toFixed(2));

            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BEARISH',
                action: 'BUY_PE',
                triggered: true,
                status: 'PASSED',
                entryPrice,
                stopLoss,
                target,
                riskPoints,
                rewardPoints,
                riskRewardRatio: minRiskReward,
                slType,
                targetType: 'OPEN_AIR_2R',
                allSupportLevels: supportsBelow,
                allResistanceLevels: findResistancesAbove(allLevels, entryPrice),
                reasons
            };
        }

        const nearestSupport = supportsBelow[0];
        const target = nearestSupport.price;
        const rewardPoints = Number((entryPrice - target).toFixed(2));
        const riskRewardRatio = Number((rewardPoints / riskPoints).toFixed(2));

        reasons.push(`Nearest Support detected at ${target} (${nearestSupport.name}).`);
        reasons.push(`Reward: ${rewardPoints} pts | Risk: ${riskPoints} pts | R:R: ${riskRewardRatio}:1.`);

        const meetsMinRR = riskRewardRatio >= minRiskReward;

        if (!meetsMinRR) {
            reasons.push(`Trade rejected: R:R ratio (${riskRewardRatio}:1) is below required ${minRiskReward}:1. Support is too close.`);
            return {
                strategy: 'OD_PATTERN',
                symbol,
                direction: 'BEARISH',
                triggered: false,
                status: 'REJECTED_LOW_RR',
                entryPrice,
                stopLoss,
                target,
                riskPoints,
                rewardPoints,
                riskRewardRatio,
                slType,
                targetType: nearestSupport.name,
                reasons
            };
        }

        reasons.push(`Strategy 1 (Bearish OD) fulfilled with >= ${minRiskReward}:1 Risk:Reward!`);

        return {
            strategy: 'OD_PATTERN',
            symbol,
            direction: 'BEARISH',
            action: 'BUY_PE',
            triggered: true,
            status: 'PASSED',
            entryPrice,
            stopLoss,
            target,
            riskPoints,
            rewardPoints,
            riskRewardRatio,
            slType,
            targetType: nearestSupport.name,
            allSupportLevels: supportsBelow,
            allResistanceLevels: findResistancesAbove(allLevels, entryPrice),
            reasons
        };
    }

    // ----------------------------------------------------
    // CASE 3: NO BREAKOUT
    // ----------------------------------------------------
    return {
        strategy: 'OD_PATTERN',
        symbol,
        triggered: false,
        status: 'NO_SETUP',
        reasons: [
            `First candle (Open: ${candle.open}, Close: ${candle.close}) did not break PDH (${pdh}) or PDL (${pdl}).`,
            `Market opened inside previous day's range [${pdl} - ${pdh}].`
        ]
    };
}

module.exports = {
    evaluateODPattern
};
