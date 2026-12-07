/**
 * Option Greeks & Intraday Decay Engine for Indian Index Options (NIFTY 50)
 * 
 * Accurately models:
 * 1. Dynamic Delta (Gamma expansion on winners, Gamma contraction on losers)
 * 2. Non-linear Intraday Theta Decay (accelerating in afternoon & near expiry)
 * 3. Stop Loss Execution: Spot Chart Trigger vs Option Premium Trigger
 * 4. Slippage and Bid-Ask Spread impact
 */

// Average Indian Index ATM weekly option parameters
const INDEX_CONFIG = {
    NIFTY: { baseDailyTheta: 20.0, spotScale: 100, defaultSlippage: 1.0, expiryDay: 4, baseLot: 25 },
    BANKNIFTY: { baseDailyTheta: 50.0, spotScale: 220, defaultSlippage: 2.0, expiryDay: 3, baseLot: 15 },
    FINNIFTY: { baseDailyTheta: 22.0, spotScale: 110, defaultSlippage: 1.0, expiryDay: 2, baseLot: 25 }
};

const BASE_DAILY_THETA = 20.0; // Points per day for ATM weekly contract (~₹20/share)
const BASE_ATM_DELTA = 0.50;   // At-The-Money delta is exactly 0.50

/**
 * Calculates effective dynamic Delta based on index spot movement from entry.
 * Gamma effect:
 * - As market moves in favor (spotMove > 0), delta expands towards 0.75 - 0.85 (captures more profit)
 * - As market moves against (spotMove < 0), delta shrinks towards 0.30 - 0.40 (cushions the point loss)
 * 
 * @param {string} direction 'BULLISH' (CE) or 'BEARISH' (PE)
 * @param {number} spotMove Points moved in spot (exitPrice - entryPrice)
 * @param {string} symbol 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY'
 * @returns {number} Effective average delta during this move
 */
function calculateDynamicDelta(direction, spotMove, symbol = 'NIFTY') {
    // Favorable move direction:
    const favorablePoints = direction === 'BULLISH' ? spotMove : -spotMove;
    const cfg = INDEX_CONFIG[symbol] || INDEX_CONFIG.NIFTY;
    const scale = cfg.spotScale;

    // Base delta = 0.50. Every scale/2 pts in favor adds ~0.10 delta.
    let endDelta = BASE_ATM_DELTA;
    if (favorablePoints >= 0) {
        endDelta = Math.min(0.85, BASE_ATM_DELTA + (favorablePoints / scale) * 0.25);
    } else {
        endDelta = Math.max(0.25, BASE_ATM_DELTA - (Math.abs(favorablePoints) / scale) * 0.20);
    }

    // Effective average delta over the price path is the mean between entry (0.50) and endDelta
    const effectiveDelta = (BASE_ATM_DELTA + endDelta) / 2;
    return Number(effectiveDelta.toFixed(3));
}

/**
 * Calculates intraday Theta decay based on trade duration and time of day.
 * 
 * @param {string|Date} entryTime ISO string or Date
 * @param {string|Date} exitTime ISO string or Date
 * @param {number} dayOfWeek 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu (Nifty Expiry), 5=Fri
 * @param {string} symbol 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY'
 * @returns {number} Theta points lost during the trade duration
 */
function calculateThetaDecay(entryTime, exitTime, dayOfWeek = 3, symbol = 'NIFTY') {
    const cfg = INDEX_CONFIG[symbol] || INDEX_CONFIG.NIFTY;
    const baseDailyTheta = cfg.baseDailyTheta;
    const expiryDay = cfg.expiryDay;

    const start = new Date(entryTime);
    const end = new Date(exitTime);

    const durationMinutes = Math.max(5, (end - start) / (1000 * 60));

    // Expiry Day multiplier
    let expiryMultiplier = 1.0;
    if (dayOfWeek === expiryDay) {
        expiryMultiplier = 1.85;
    } else if (dayOfWeek === ((expiryDay + 6) % 7)) { // Pre-expiry day
        expiryMultiplier = 1.25;
    } else {
        expiryMultiplier = 0.85;
    }

    // Determine time-of-day weighting
    const startHour = start.getHours() + start.getMinutes() / 60;
    let minuteDecayRate = 0;

    if (startHour < 11.0) {
        minuteDecayRate = (baseDailyTheta * 0.15 / 105) * expiryMultiplier;
    } else if (startHour < 13.5) {
        minuteDecayRate = (baseDailyTheta * 0.35 / 150) * expiryMultiplier;
    } else {
        minuteDecayRate = (baseDailyTheta * 0.50 / 120) * expiryMultiplier;
    }

    const totalThetaLoss = durationMinutes * minuteDecayRate;
    return Number(totalThetaLoss.toFixed(2));
}

/**
 * Full Option Pricing Simulator for an Intraday Trade
 * 
 * Evaluates:
 * 1. Spot PnL (in Index Points)
 * 2. Effective Delta (Gamma-adjusted)
 * 3. Delta Gain/Loss = Spot PnL * Effective Delta
 * 4. Theta Decay = Time decay points lost
 * 5. Net Option Premium PnL = Delta PnL - Theta Decay - Slippage
 * 
 * @param {Object} trade Details of the trade from backtest
 * @param {Object} options Configuration flags
 * @returns {Object} Comprehensive Greeks breakdown
 */
function simulateOptionTrade(trade, options = {}) {
    const symbol = trade.symbol || options.symbol || 'NIFTY';
    const cfg = INDEX_CONFIG[symbol] || INDEX_CONFIG.NIFTY;

    const {
        lotSize = cfg.baseLot,
        slippagePoints = cfg.defaultSlippage,
        useGreeks = true
    } = options;

    const spotPnl = trade.pnlPoints;
    const isBullish = trade.direction === 'BULLISH';
    const entryDate = new Date(trade.entryTime);
    const dayOfWeek = entryDate.getDay();

    if (!useGreeks) {
        // Naive 0.50 delta without theta
        const naiveOptionPts = Number((spotPnl * 0.50).toFixed(2));
        const naiveRupees = Number((naiveOptionPts * lotSize).toFixed(2));
        return {
            effectiveDelta: 0.50,
            deltaPoints: naiveOptionPts,
            thetaDecayPoints: 0,
            slippagePoints: 0,
            netOptionPoints: naiveOptionPts,
            netRupees: naiveRupees,
            slTriggerMismatch: false
        };
    }

    // 1. Calculate dynamic delta
    const effectiveDelta = calculateDynamicDelta(trade.direction, isBullish ? spotPnl : -spotPnl, symbol);

    // 2. Gross Delta points
    const deltaPoints = Number((spotPnl * effectiveDelta).toFixed(2));

    // 3. Theta decay points lost
    const thetaPoints = calculateThetaDecay(trade.entryTime, trade.exitTime, dayOfWeek, symbol);

    // 4. Net option points gained/lost
    // If trade is in profit, theta decay reduces profit.
    // If trade is in loss (SL hit), theta decay worsens the loss!
    let netOptionPoints = 0;
    if (deltaPoints >= 0) {
        netOptionPoints = deltaPoints - thetaPoints - slippagePoints;
    } else {
        netOptionPoints = deltaPoints - thetaPoints - slippagePoints; // Both negative
    }
    netOptionPoints = Number(netOptionPoints.toFixed(2));

    const netRupees = Number((netOptionPoints * lotSize).toFixed(2));

    // 5. Check for Stop-Loss Trigger Mismatch:
    // If Spot did not hit SL, but theta decay + small adverse move caused > 30% option value loss
    const slTriggerMismatch = (trade.outcome === 'WIN' && netOptionPoints < 0) || 
                              (trade.outcome === 'LOSS' && Math.abs(netOptionPoints) > (trade.riskPoints * 0.65));

    return {
        effectiveDelta,
        deltaPoints,
        thetaDecayPoints: thetaPoints,
        slippagePoints,
        netOptionPoints,
        netRupees,
        slTriggerMismatch
    };
}

module.exports = {
    calculateDynamicDelta,
    calculateThetaDecay,
    simulateOptionTrade,
    BASE_DAILY_THETA,
    BASE_ATM_DELTA
};

