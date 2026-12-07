import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { RiskConfigState } from '../types';
import { ShieldAlert, CheckCircle, RefreshCw, TrendingUp, Sliders, Save } from 'lucide-react';

export const GreeksAndRiskView: React.FC = () => {
  const [config, setConfig] = useState<RiskConfigState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Form states for user-editable controls
  const [maxTrades, setMaxTrades] = useState<number>(2);
  const [maxLossStreak, setMaxLossStreak] = useState<number>(2);
  const [dailyLossLimit, setDailyLossLimit] = useState<number>(3.5);
  const [weeklyLossLimit, setWeeklyLossLimit] = useState<number>(7.0);

  useEffect(() => {
    fetchRiskConfig();
  }, []);

  const fetchRiskConfig = async () => {
    setLoading(true);
    try {
      const res = await api.getRiskConfig();
      if (res.success && res.config) {
        setConfig(res.config);
        setMaxTrades(res.config.maxDailyTrades ?? 2);
        setMaxLossStreak(res.config.maxDailyLossStreak ?? 2);
        setDailyLossLimit(res.config.dailyLossLimitPct ?? 3.5);
        setWeeklyLossLimit(res.config.weeklyLossLimitPct ?? 7.0);
      }
    } catch (err: any) {
      console.error('Failed to load risk config:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRiskLimits = async () => {
    setSaving(true);
    try {
      await api.updateRiskConfig({
        maxDailyTrades: maxTrades,
        maxDailyLossStreak: maxLossStreak,
        dailyLossLimitPct: dailyLossLimit,
        weeklyLossLimitPct: weeklyLossLimit,
      });
      setMessage('✅ Risk settings updated! Your custom limits are now live in the engine.');
      await fetchRiskConfig();
    } catch (err: any) {
      alert('Error updating risk limits: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleKillSwitch = async (daily: boolean) => {
    if (!config) return;
    setSaving(true);
    try {
      await api.updateRiskConfig({
        dailyKillSwitchActive: daily ? !config.dailyKillSwitchActive : config.dailyKillSwitchActive,
        weeklyKillSwitchActive: !daily ? !config.weeklyKillSwitchActive : config.weeklyKillSwitchActive,
      });
      setMessage('Kill Switch status updated.');
      await fetchRiskConfig();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const res = await api.resetKillSwitch();
      setMessage(res.message);
      await fetchRiskConfig();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRegimeChange = async (regime: string) => {
    setSaving(true);
    try {
      await api.updateRiskConfig({ marketRegime: regime });
      setMessage(`Market Regime shifted to ${regime}`);
      await fetchRiskConfig();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-xs text-slate-500">
        Loading institutional risk engine parameters...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <ShieldAlert className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">Institutional Risk Management Engine</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure your exact daily trade count, consecutive SL limit, and loss ceilings.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleReset}
            disabled={saving}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold cursor-pointer transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Kill Switches</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-emerald-600 font-bold">✕</button>
        </div>
      )}

      {/* ================= INTERACTIVE RISK CONTROLS ================= */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white border border-slate-700 rounded-xl p-6 shadow-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black tracking-tight text-white uppercase">
              Playable Risk & Circuit Breaker Settings
            </h3>
          </div>
          <button
            onClick={handleSaveRiskLimits}
            disabled={saving}
            className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs rounded-lg transition-all shadow-md cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Apply Risk Rules'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-5 pt-3 border-t border-slate-700/80">
          {/* 1. Max Daily Trades */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
              <span>Max Trades / Day</span>
              <span className="font-mono text-emerald-400 font-bold">{maxTrades} Trades</span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => setMaxTrades(Math.max(1, maxTrades - 1))}
                className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center font-bold text-white text-base cursor-pointer"
              >
                -
              </button>
              <input
                type="number"
                min="1"
                max="10"
                value={maxTrades}
                onChange={(e) => setMaxTrades(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full text-center py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono font-bold text-sm text-white"
              />
              <button
                onClick={() => setMaxTrades(Math.min(10, maxTrades + 1))}
                className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center font-bold text-white text-base cursor-pointer"
              >
                +
              </button>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">
              Engine halts new entries once {maxTrades} trades are completed today.
            </p>
          </div>

          {/* 2. Consecutive SL Limit */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
              <span>Stop-Loss Limit</span>
              <span className="font-mono text-amber-400 font-bold">{maxLossStreak} Losses</span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => setMaxLossStreak(Math.max(1, maxLossStreak - 1))}
                className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center font-bold text-white text-base cursor-pointer"
              >
                -
              </button>
              <input
                type="number"
                min="1"
                max="5"
                value={maxLossStreak}
                onChange={(e) => setMaxLossStreak(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full text-center py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono font-bold text-sm text-white"
              />
              <button
                onClick={() => setMaxLossStreak(Math.min(5, maxLossStreak + 1))}
                className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center font-bold text-white text-base cursor-pointer"
              >
                +
              </button>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">
              Kill switch activates if {maxLossStreak} consecutive SL hits occur in a single day.
            </p>
          </div>

          {/* 3. Daily Loss Ceiling */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
              <span>Daily Loss Cap</span>
              <span className="font-mono text-red-400 font-bold">-{dailyLossLimit}%</span>
            </div>
            <input
              type="range"
              min="1.0"
              max="10.0"
              step="0.5"
              value={dailyLossLimit}
              onChange={(e) => setDailyLossLimit(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
              <span>1.0%</span>
              <span className="font-bold text-white">₹{Math.round((10000 * dailyLossLimit) / 100)} max loss</span>
              <span>10.0%</span>
            </div>
          </div>

          {/* 4. Weekly Loss Ceiling */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
              <span>Weekly Loss Cap</span>
              <span className="font-mono text-red-400 font-bold">-{weeklyLossLimit}%</span>
            </div>
            <input
              type="range"
              min="3.0"
              max="15.0"
              step="0.5"
              value={weeklyLossLimit}
              onChange={(e) => setWeeklyLossLimit(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
              <span>3.0%</span>
              <span className="font-bold text-white">₹{Math.round((10000 * weeklyLossLimit) / 100)} max loss</span>
              <span>15.0%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Grid of Key Circuit Breakers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Daily Kill Switch */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Daily Loss Circuit</span>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
              config?.dailyKillSwitchActive ? 'bg-red-100 text-red-700' : 'bg-emerald-50 text-emerald-700'
            }`}>
              {config?.dailyKillSwitchActive ? 'TRIGGERED (HALTED)' : 'ARMED & ACTIVE'}
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            -{config?.dailyLossLimitPct}%
          </div>
          <p className="text-xs text-slate-400 font-medium leading-relaxed">
            Trading halted immediately for the rest of the session if daily equity drops ≥ {config?.dailyLossLimitPct}% or after {config?.maxDailyLossStreak ?? 2} consecutive strategy losses.
          </p>
          <button
            onClick={() => handleToggleKillSwitch(true)}
            className="w-full mt-2 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
          >
            {config?.dailyKillSwitchActive ? 'Deactivate Kill Switch' : 'Simulate Daily Trip'}
          </button>
        </div>

        {/* Weekly Kill Switch */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Weekly Drawdown Limit</span>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
              config?.weeklyKillSwitchActive ? 'bg-red-100 text-red-700' : 'bg-emerald-50 text-emerald-700'
            }`}>
              {config?.weeklyKillSwitchActive ? 'HALTED FOR WEEK' : 'HEALTHY'}
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            -{config?.weeklyLossLimitPct}%
          </div>
          <p className="text-xs text-slate-400 font-medium leading-relaxed">
            Hard account-level shutdown if cumulative weekly losses cross {config?.weeklyLossLimitPct}%. Requires quantitative risk audit before resumption.
          </p>
          <button
            onClick={() => handleToggleKillSwitch(false)}
            className="w-full mt-2 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
          >
            {config?.weeklyKillSwitchActive ? 'Clear Weekly Lock' : 'Simulate Weekly Trip'}
          </button>
        </div>

        {/* Peak Drawdown Throttle */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Peak Drawdown Throttle</span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
              SAFETY THROTTLE
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            -{config?.peakDrawdownThrottlePct}%
          </div>
          <p className="text-xs text-slate-400 font-medium leading-relaxed">
            When drawdown from High-Water Mark reaches {config?.peakDrawdownThrottlePct}%, lots are forcibly capped to ≤ 5 lots to avoid drawdown traps.
          </p>
          <div className="text-xs text-slate-500 font-medium">
            Current Drawdown: <strong className="text-slate-800">{config?.currentDrawdownPct}%</strong>
          </div>
        </div>
      </div>

      {/* Capital Compounding Sizing Matrix & Market Regime */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Capital Compounding Sizing Matrix (2 Cols) */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Capital Sizing & Compounding Tiers</h3>
              <p className="text-xs text-slate-400 font-medium mt-0.5">
                Dynamic lot expansion based on account equity (Base ₹10,000 + ₹8,000 Monthly SIP).
              </p>
            </div>
            <div className="flex items-center space-x-2 text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Recommended Lots: NIFTY ({config?.recommendedLots?.NIFTY || 1}) • BN ({config?.recommendedLots?.BANKNIFTY || 1})</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                  <th className="pb-2.5">Capital Range</th>
                  <th className="pb-2.5">Max Lots Allowed</th>
                  <th className="pb-2.5">Risk Protocol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {config?.riskTiers?.map((tier, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60">
                    <td className="py-2.5 font-mono font-bold text-slate-900">{tier.range}</td>
                    <td className="py-2.5 font-mono font-semibold text-emerald-600">{tier.lots} Lots</td>
                    <td className="py-2.5 text-slate-500">{tier.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Market Regime Classifier */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-1">Market Regime Filter</h3>
            <p className="text-xs text-slate-400 font-medium mb-4">
              Dynamically activates or dampens breakout strategies based on ATR & VWAP slopes.
            </p>

            <div className="space-y-2.5">
              {[
                { id: 'TRENDING', name: 'Trending Regime', desc: 'Allows CPR_BO, RCBO, GCR with full normal risk.' },
                { id: 'RANGING', name: 'Ranging / Sideways', desc: 'Dampens false breakouts. Favors PPT & Retracement.' },
                { id: 'HIGH_VOLATILITY', name: 'High Volatility', desc: 'Cuts quantity by 50%. Enforces wide trailing stops.' },
              ].map((reg) => (
                <div
                  key={reg.id}
                  onClick={() => handleRegimeChange(reg.id)}
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    config?.marketRegime === reg.id
                      ? 'border-emerald-500 bg-emerald-50/40 text-slate-900 font-bold shadow-2xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span>{reg.name}</span>
                    {config?.marketRegime === reg.id && (
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 font-normal mt-0.5">{reg.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 text-xs text-slate-400 font-medium">
            Active Regime: <strong className="text-slate-800">{config?.marketRegime}</strong>
          </div>
        </div>
      </div>
    </div>
  );
};
