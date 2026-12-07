import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Cpu, CheckCircle2, Flame, Layers, Power, Check } from 'lucide-react';

interface DynamicStrategyItem {
  id: number;
  name: string;
  code: string;
  timeframe: string;
  tag: string;
  action: string;
  tradesCount: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  profitFactor: number;
  rank: string;
}

export const StrategyMatrixView: React.FC = () => {
  const [strategies, setStrategies] = useState<DynamicStrategyItem[]>([]);
  const [strategyConfig, setStrategyConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      const [perfRes, configRes] = await Promise.all([
        api.getStrategyPerformance(),
        api.getStrategyConfig(),
      ]);

      if (perfRes.success && perfRes.strategies) {
        setStrategies(perfRes.strategies);
      }
      if (configRes.success && configRes.config) {
        setStrategyConfig(configRes.config);
      }
    } catch (err) {
      console.error('Failed to load strategy matrix data:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleToggleStrategy = async (code: string) => {
    if (!strategyConfig) return;
    const currentVal = strategyConfig.strategies?.[code] !== false; // default true
    const newVal = !currentVal;

    // Optimistic UI update
    setStrategyConfig((prev: any) => ({
      ...prev,
      strategies: {
        ...prev.strategies,
        [code]: newVal,
      },
    }));

    setSavingCode(code);
    try {
      await api.updateStrategyConfig({
        strategies: {
          [code]: newVal,
        },
      });
      showToast(`${code} Strategy is now ${newVal ? 'ACTIVATED' : 'DISABLED'}`);
    } catch (err: any) {
      alert('Failed to update strategy: ' + err.message);
      loadData(); // rollback
    } finally {
      setSavingCode(null);
    }
  };

  const handleToggleIndex = async (indexName: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY') => {
    if (!strategyConfig) return;
    const currentVal = strategyConfig.indices?.[indexName] !== false;
    const newVal = !currentVal;

    setStrategyConfig((prev: any) => ({
      ...prev,
      indices: {
        ...prev.indices,
        [indexName]: newVal,
      },
    }));

    try {
      await api.updateStrategyConfig({
        indices: {
          [indexName]: newVal,
        },
      });
      showToast(`${indexName} trading is now ${newVal ? 'ENABLED' : 'MUTED'}`);
    } catch (err: any) {
      alert('Failed to toggle index: ' + err.message);
      loadData();
    }
  };

  const handleToggleMasterAuto = async () => {
    if (!strategyConfig) return;
    const currentVal = strategyConfig.autoTradingEnabled !== false;
    const newVal = !currentVal;

    setStrategyConfig((prev: any) => ({
      ...prev,
      autoTradingEnabled: newVal,
    }));

    try {
      await api.updateStrategyConfig({
        autoTradingEnabled: newVal,
      });
      showToast(`Master Auto-Trading Engine is now ${newVal ? 'ARMED' : 'PAUSED'}`);
    } catch (err: any) {
      alert('Failed to toggle auto trading: ' + err.message);
      loadData();
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const filtered = strategies.filter((s) => {
    if (activeFilter === 'ALL') return true;
    if (activeFilter === 'ELITE') return s.rank.includes('Elite');
    if (activeFilter === 'ACTIVE') return strategyConfig?.strategies?.[s.code] !== false;
    if (activeFilter === 'DISABLED') return strategyConfig?.strategies?.[s.code] === false;
    return s.tag === activeFilter;
  });

  const activeCount = strategies.filter(
    (s) => strategyConfig?.strategies?.[s.code] !== false
  ).length;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center space-x-2 text-xs font-semibold animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header & Multi-Index Command Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <Cpu className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Quantitative Strategy Command Matrix (14 Engines)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Select which strategies and indices are active. Inactive strategies will be completely ignored by the execution engine.
            </p>
          </div>

          {/* Master Auto-Trading Switch */}
          <button
            onClick={handleToggleMasterAuto}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs ${
              strategyConfig?.autoTradingEnabled !== false
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>
              {strategyConfig?.autoTradingEnabled !== false
                ? 'AUTO-TRADING ARMED'
                : 'AUTO-TRADING PAUSED'}
            </span>
          </button>
        </div>

        {/* Index Selector Pills & Quick Stats */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Monitored Indices:
            </span>
            {(['NIFTY', 'BANKNIFTY', 'FINNIFTY'] as const).map((idxName) => {
              const isEnabled = strategyConfig?.indices?.[idxName] !== false;
              return (
                <button
                  key={idxName}
                  onClick={() => handleToggleIndex(idxName)}
                  className={`px-3 py-1 rounded-lg font-mono text-xs font-bold transition-all cursor-pointer border ${
                    isEnabled
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                      : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                  }`}
                >
                  {isEnabled ? '✓ ' : '✕ '} {idxName}
                </button>
              );
            })}
          </div>

          <div className="flex items-center space-x-2 text-[11px] font-medium text-slate-500">
            <span>
              Active Strategies:{' '}
              <strong className="text-slate-900 font-bold font-mono">
                {activeCount} / {strategies.length || 14}
              </strong>
            </span>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1 rounded-lg text-xs font-semibold">
          {[
            { id: 'ALL', label: 'All 14' },
            { id: 'ACTIVE', label: `🟢 Active (${activeCount})` },
            { id: 'DISABLED', label: `⚪ Disabled (${(strategies.length || 14) - activeCount})` },
            { id: 'ELITE', label: '🔥 Top 5 Elite' },
            { id: 'Breakout', label: 'Breakouts' },
            { id: 'Retracement', label: 'Retracements' },
            { id: 'Reversal', label: 'Reversals' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                activeFilter === f.id
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of 14 Strategies with Interactive Toggle Switches */}
      {loading ? (
        <div className="text-xs text-slate-500 p-8 text-center flex items-center justify-center space-x-2">
          <Layers className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Loading strategy engines and switches...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((strat) => {
            const isElite = strat.rank.includes('Elite');
            const isProfit = strat.netPnl >= 0;
            const isEnabled = strategyConfig?.strategies?.[strat.code] !== false;
            const isSaving = savingCode === strat.code;

            return (
              <div
                key={strat.id}
                className={`bg-white border rounded-xl p-5 shadow-2xs flex flex-col justify-between transition-all ${
                  isEnabled
                    ? isElite
                      ? 'border-emerald-300 ring-1 ring-emerald-100 hover:shadow-md'
                      : 'border-slate-200 hover:shadow-md'
                    : 'border-slate-200 bg-slate-50/60 opacity-60'
                }`}
              >
                <div>
                  {/* Top Bar: Code & Interactive Toggle Switch */}
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-mono text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                      #{strat.id.toString().padStart(2, '0')} • {strat.code}
                    </span>

                    {/* Interactive Toggle Switch */}
                    <button
                      onClick={() => handleToggleStrategy(strat.code)}
                      disabled={isSaving}
                      className="flex items-center space-x-1.5 cursor-pointer focus:outline-hidden"
                      title={isEnabled ? 'Click to Disable' : 'Click to Enable'}
                    >
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider ${
                          isEnabled ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      >
                        {isEnabled ? 'Active' : 'Disabled'}
                      </span>
                      {isEnabled ? (
                        <div className="w-8 h-4.5 bg-emerald-500 rounded-full relative transition-colors">
                          <div className="w-3.5 h-3.5 bg-white rounded-full absolute top-0.5 right-0.5 shadow-xs"></div>
                        </div>
                      ) : (
                        <div className="w-8 h-4.5 bg-slate-300 rounded-full relative transition-colors">
                          <div className="w-3.5 h-3.5 bg-white rounded-full absolute top-0.5 left-0.5 shadow-xs"></div>
                        </div>
                      )}
                    </button>
                  </div>

                  <h3
                    className={`text-sm font-bold leading-snug ${
                      isEnabled ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {strat.name}
                  </h3>

                  <div className="flex items-center space-x-2 mt-2">
                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      TF: {strat.timeframe}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-mono">
                      {strat.action}
                    </span>
                    {isElite && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 flex items-center space-x-0.5">
                        <Flame className="w-3 h-3 text-emerald-600 fill-emerald-500 inline" />
                        <span>Elite</span>
                      </span>
                    )}
                  </div>

                  {/* Win rate progress */}
                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[11px] font-medium text-slate-500">
                        Historical Win Rate ({strat.wins}W / {strat.losses}L)
                      </span>
                      <span className="font-mono font-bold text-slate-900">{strat.winRate}%</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isEnabled
                            ? isElite
                              ? 'bg-emerald-500'
                              : 'bg-slate-800'
                            : 'bg-slate-300'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, strat.winRate))}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                {/* Footer State */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>
                    Net P&L:{' '}
                    <strong className={isProfit ? 'text-emerald-600 font-mono' : 'text-red-500 font-mono'}>
                      {isProfit ? '+' : ''}₹{strat.netPnl.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                    </strong>
                  </span>
                  <span
                    className={`flex items-center space-x-1 font-semibold ${
                      isEnabled ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${isEnabled ? 'text-emerald-500' : 'text-slate-300'}`}
                    />
                    <span>{isEnabled ? 'Scanner Armed' : 'Bypassed'}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
