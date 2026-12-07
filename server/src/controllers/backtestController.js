const Trade = require('../models/Trade');
const RiskConfig = require('../models/RiskConfig');

exports.getAuditSummary = async (req, res) => {
    try {
        const trades = await Trade.find({ status: { $ne: 'Open (Live)' } }).lean();
        const config = await RiskConfig.findOne().lean() || { baseCapital: 10000, peakEquity: 10000 };

        const totalTrades = trades.length;
        const totalProfitTrades = trades.filter(t => (t.netPnl || 0) > 0);
        const totalLossTrades = trades.filter(t => (t.netPnl || 0) <= 0);

        const totalWins = totalProfitTrades.length;
        const totalLosses = totalLossTrades.length;
        const overallWinRate = totalTrades > 0 ? Number(((totalWins / totalTrades) * 100).toFixed(1)) : 0;

        const baseCap = config.baseCapital || 10000;
        let runningBalance = baseCap;
        let peakBal = baseCap;
        let lowestBal = baseCap;
        let maxDrawdownCash = 0;
        let maxDrawdownPct = 0;

        trades.forEach(t => {
            runningBalance += (t.netPnl || 0);
            if (runningBalance > peakBal) peakBal = runningBalance;
            if (runningBalance < lowestBal) lowestBal = runningBalance;

            const cashDrop = peakBal - runningBalance;
            if (cashDrop > maxDrawdownCash) maxDrawdownCash = cashDrop;

            const ddPct = ((peakBal - runningBalance) / peakBal) * 100;
            if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
        });

        const netProfit = Number((runningBalance - baseCap).toFixed(2));
        const totalInvested = 106000; // ₹10k base + 12 x ₹8k SIP
        const multiplier = totalInvested > 0 ? Number(((runningBalance) / totalInvested).toFixed(2)) : 1;

        // Breakdown by Index
        const indexStats = {
            BANKNIFTY: { trades: 0, wins: 0, pnl: 0 },
            NIFTY: { trades: 0, wins: 0, pnl: 0 },
            FINNIFTY: { trades: 0, wins: 0, pnl: 0 },
        };

        trades.forEach(t => {
            const sym = t.index || 'NIFTY';
            if (indexStats[sym]) {
                indexStats[sym].trades++;
                if ((t.netPnl || 0) > 0) indexStats[sym].wins++;
                indexStats[sym].pnl += (t.netPnl || 0);
            }
        });

        const totalIndexPnl = Object.values(indexStats).reduce((sum, s) => sum + s.pnl, 0) || 1;

        const indexBreakdown = Object.keys(indexStats).map(sym => {
            const s = indexStats[sym];
            const pnl = Number(s.pnl.toFixed(2));
            const share = Number(((pnl / totalIndexPnl) * 100).toFixed(1));
            const wr = s.trades > 0 ? Number(((s.wins / s.trades) * 100).toFixed(1)) : 0;
            return {
                index: sym,
                trades: s.trades,
                wins: s.wins,
                winRate: wr,
                netPnl: pnl,
                contributionPct: Math.max(0, share),
            };
        });

        res.json({
            success: true,
            audit: {
                totalInvested,
                endingBalance: Number(runningBalance.toFixed(2)),
                netRealizedProfit: netProfit,
                multiplier,
                lowestBalance: Number(lowestBal.toFixed(2)),
                peakBalance: Number(peakBal.toFixed(2)),
                maxDrawdownPct: Number(maxDrawdownPct.toFixed(1)),
                totalTrades,
                totalWins,
                totalLosses,
                overallWinRate,
                indexBreakdown,
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const { runVisualBacktest, STRATEGIES_LIST } = require('../services/backtestEngine');

exports.getStrategies = async (req, res) => {
    try {
        res.json({
            success: true,
            strategies: STRATEGIES_LIST
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.runBacktest = async (req, res) => {
    try {
        const {
            symbol = 'NIFTY',
            strategyId = 'ALL',
            selectedStrategies,
            fromDate,
            toDate,
            daysCount = 30,
            initialCapital = 10000,
            monthlyDeposit = 0,
            compoundingEnabled = true
        } = req.body;

        const result = await runVisualBacktest({
            symbol,
            strategyId,
            selectedStrategies,
            fromDate,
            toDate,
            daysCount: Number(daysCount) || 30,
            initialCapital: Number(initialCapital) || 10000,
            monthlyDeposit: Number(monthlyDeposit) || 0,
            compoundingEnabled: compoundingEnabled !== false
        });

        res.json(result);
    } catch (error) {
        console.error('[BacktestController] runBacktest error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
};


