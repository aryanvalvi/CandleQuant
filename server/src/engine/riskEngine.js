/**
 * CandleQuant Production Institutional Risk Engine
 * 
 * Features:
 * 1. Capital-Tier Compounding with Max Lots Ceiling (1 Lot per ₹10k, Cap: 20 Lots)
 * 2. Daily Kill Switch: -3.5% daily drawdown or 2 consecutive losses per day halts trading for that day
 * 3. Weekly Kill Switch: -7.0% weekly drawdown halts trading for remainder of the calendar week
 * 4. Market Regime Filter:
 *    - TRENDING: Normal lot sizing
 *    - RANGING: Breakout strategies (CPR_BO & STAR) dynamically scaled down by 50%
 *    - HIGH_VOLATILITY: Scaled down by 30%
 * 5. Per-Strategy Risk Monitoring & Recovery
 * 6. Daily Reset at 09:15 AM (Prevents multi-week lockouts and captures sustained market trends)
 */

class RiskEngine {
    constructor(config = {}) {
        this.initialCapital = config.initialCapital || 10000;
        this.capital = this.initialCapital;
        this.peakBalance = this.initialCapital;
        this.lowestBalance = this.initialCapital;

        // Position Sizing Parameters
        this.capitalPerLot = config.capitalPerLot || 10000;
        this.maxLotsCap = config.maxLotsCap || 20;
        this.niftyLotSize = config.niftyLotSize || 25;

        // Circuit Breaker Thresholds
        this.dailyLossLimitPct = config.dailyLossLimitPct || 3.5;   // -3.5%
        this.weeklyLossLimitPct = config.weeklyLossLimitPct || 7.0; // -7.0%
        this.maxDailyTrades = config.maxDailyTrades || 2;
        this.maxDailyLossStreak = config.maxDailyLossStreak || 2;
        this.useRegimeFilter = config.useRegimeFilter !== undefined ? config.useRegimeFilter : true;

        // Daily State
        this.currentDate = null;
        this.dayStartBalance = this.capital;
        this.dayPnL = 0;
        this.dayTrades = 0;
        this.dayLossStreak = 0;
        this.dayHalted = false;
        this.dailyKillSwitchTriggered = false;

        // Weekly State
        this.currentWeekKey = null;
        this.weekStartBalance = this.capital;
        this.weekPnL = 0;
        this.weekHalted = false;
        this.weeklyKillSwitchTriggered = false;

        // Strategy Trackers
        this.strategyStats = new Map();
        this.strategyLossStreak = new Map();
        this.strategyCooldownUntil = new Map();

        // Metrics & Audit
        this.metrics = {
            dailyKillSwitchFired: 0,
            weeklyKillSwitchFired: 0,
            regimesEncountered: { TRENDING: 0, RANGING: 0, HIGH_VOLATILITY: 0 }
        };
    }

    /**
     * Call at the start of every trading day (09:15 AM)
     */
    startDay(session) {
        this.currentDate = session.date;
        this.dayStartBalance = this.capital;
        this.dayPnL = 0;
        this.dayTrades = 0;
        this.dayLossStreak = 0;
        this.dayHalted = false;
        this.dailyKillSwitchTriggered = false;
        this.strategyCooldownUntil.clear();

        // Check Weekly Reset
        const weekKey = this._getWeekKey(session.date);
        if (weekKey !== this.currentWeekKey) {
            this.currentWeekKey = weekKey;
            this.weekStartBalance = this.capital;
            this.weekPnL = 0;
            this.weekHalted = false;
            this.weeklyKillSwitchTriggered = false;
        }

        // Classify Market Regime
        this.currentRegime = this._classifyRegime(session);
        this.metrics.regimesEncountered[this.currentRegime]++;
    }

    /**
     * Add monthly SIP capital
     */
    addSipDeposit(amount) {
        this.capital += amount;
        this.dayStartBalance += amount;
        this.weekStartBalance += amount;
        if (this.capital > this.peakBalance) {
            this.peakBalance = this.capital;
        }
    }

    /**
     * Evaluate if a signal can be executed and determine lot size
     */
    evaluateTradeSignal(trade, currentTime) {
        const stratId = trade.strategyId;

        // Weekly Kill Switch Check
        if (this.weeklyKillSwitchTriggered || this.weekHalted) {
            return { allowed: false, reason: 'BLOCKED_BY_WEEKLY_KILL_SWITCH', lotSize: 0 };
        }

        // Daily Kill Switch Check
        if (this.dailyKillSwitchTriggered || this.dayHalted) {
            return { allowed: false, reason: 'BLOCKED_BY_DAILY_KILL_SWITCH', lotSize: 0 };
        }

        // Frequency Limit Check
        if (this.dayTrades >= this.maxDailyTrades) {
            return { allowed: false, reason: 'BLOCKED_MAX_DAILY_TRADES_REACHED', lotSize: 0 };
        }

        // Strategy cooldown
        const cooldownTime = this.strategyCooldownUntil.get(stratId);
        if (cooldownTime && new Date(currentTime).getTime() < cooldownTime) {
            return { allowed: false, reason: `STRATEGY_${stratId}_IN_COOLDOWN`, lotSize: 0 };
        }

        // Calculate Position Sizing
        let lots = Math.max(1, Math.floor(this.capital / this.capitalPerLot));

        // Regime Filter
        if (this.useRegimeFilter) {
            if (this.currentRegime === 'RANGING') {
                if (stratId === 'CPR_BO' || stratId === 'STAR') {
                    lots = Math.max(1, Math.floor(lots * 0.50));
                }
            } else if (this.currentRegime === 'HIGH_VOLATILITY') {
                lots = Math.max(1, Math.floor(lots * 0.70));
            }
        }

        // Hard Ceiling
        lots = Math.min(lots, this.maxLotsCap);

        return {
            allowed: true,
            reason: 'APPROVED',
            lotSize: lots,
            regime: this.currentRegime
        };
    }

    /**
     * Record completed trade
     */
    recordTrade(trade, greeks, lotCount) {
        const pnl = greeks.netRupees;
        const stratId = trade.strategyId;

        this.capital += pnl;
        this.capital = Number(this.capital.toFixed(2));
        this.dayPnL += pnl;
        this.weekPnL += pnl;
        this.dayTrades++;

        if (this.capital > this.peakBalance) this.peakBalance = this.capital;
        if (this.capital < this.lowestBalance) this.lowestBalance = this.capital;

        // Track stats
        if (!this.strategyStats.has(stratId)) {
            this.strategyStats.set(stratId, { id: stratId, trades: 0, wins: 0, losses: 0, pnl: 0 });
        }
        const sStat = this.strategyStats.get(stratId);
        sStat.trades++;
        sStat.pnl += pnl;

        if (pnl > 0) {
            sStat.wins++;
            this.dayLossStreak = 0;
            this.strategyLossStreak.set(stratId, 0);
        } else {
            sStat.losses++;
            this.dayLossStreak++;
            const sStreak = (this.strategyLossStreak.get(stratId) || 0) + 1;
            this.strategyLossStreak.set(stratId, sStreak);

            if (stratId === 'CPR_BO' && sStreak >= 2) {
                const exitMs = new Date(trade.exitTime).getTime();
                this.strategyCooldownUntil.set(stratId, exitMs + (30 * 60 * 1000));
            }
        }

        // Daily Kill Switch (-3.5% or 2 consecutive losses)
        const dayLossPct = (this.dayPnL / this.dayStartBalance) * 100;
        if (dayLossPct <= -this.dailyLossLimitPct || this.dayLossStreak >= this.maxDailyLossStreak) {
            this.dailyKillSwitchTriggered = true;
            this.dayHalted = true;
            this.metrics.dailyKillSwitchFired++;
        }

        // Weekly Kill Switch (-7.0%)
        const weekLossPct = (this.weekPnL / this.weekStartBalance) * 100;
        if (weekLossPct <= -this.weeklyLossLimitPct) {
            this.weeklyKillSwitchTriggered = true;
            this.weekHalted = true;
            this.metrics.weeklyKillSwitchFired++;
        }
    }

    _classifyRegime(session) {
        const priorDaily = session.priorDailyOHLC || session.sessionOHLC;
        const sOHLC = session.sessionOHLC;

        const pivot = (priorDaily.high + priorDaily.low + priorDaily.close) / 3;
        const bc = (priorDaily.high + priorDaily.low) / 2;
        const tc = (2 * pivot) - bc;
        const cprWidthPct = (Math.abs(tc - bc) / pivot) * 100;

        const openPrice = sOHLC.open;
        const priorClose = priorDaily.close;
        const gapPct = Math.abs((openPrice - priorClose) / priorClose) * 100;

        if (gapPct > 1.2 || ((sOHLC.high - sOHLC.low) / openPrice * 100) > 1.8) {
            return 'HIGH_VOLATILITY';
        } else if (cprWidthPct < 0.15) {
            return 'TRENDING';
        } else if (cprWidthPct > 0.35) {
            return 'RANGING';
        }

        return 'TRENDING';
    }

    _getWeekKey(dateStr) {
        const d = new Date(dateStr);
        const oneJan = new Date(d.getFullYear(), 0, 1);
        const wNum = Math.ceil((((d - oneJan) / 86400000) + d.getDay() + 1) / 7);
        return `${d.getFullYear()}-W${wNum}`;
    }
}

module.exports = { RiskEngine };
