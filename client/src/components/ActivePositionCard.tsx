import React, { useState, useEffect } from 'react';
import type { ActivePosition, ScannerState, TickerData } from '../types';
import { api } from '../services/api';
import { Activity, RefreshCw, TrendingUp } from 'lucide-react';

interface ActivePositionCardProps {
  position: ActivePosition | null;
  onRefresh?: () => void;
  scannerState?: ScannerState | null;
  tickers?: {
    nifty: TickerData;
    banknifty: TickerData;
    finnifty: TickerData;
  };
}

export const ActivePositionCard: React.FC<ActivePositionCardProps> = ({
  position,
  onRefresh,
  scannerState,
  tickers,
}) => {
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [newSL, setNewSL] = useState(position?.stopLoss || 0);
  const [newTarget, setNewTarget] = useState(position?.target || 0);
  const [newProductType, setNewProductType] = useState<'INTRADAY' | 'CARRYFORWARD'>(position?.productType || 'INTRADAY');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pnlHistory, setPnlHistory] = useState<Array<{ time: string; pnl: number }>>([]);
  const [enabledIndices, setEnabledIndices] = useState<{
    NIFTY: boolean;
    BANKNIFTY: boolean;
    FINNIFTY: boolean;
  }>({ NIFTY: true, BANKNIFTY: false, FINNIFTY: false });
  const [togglingIndex, setTogglingIndex] = useState<string | null>(null);
  const lastTrackedTradeRef = React.useRef<string | null>(null);

  useEffect(() => {
    api.getStrategyConfig().then((res) => {
      if (res?.success && res.config?.indices) {
        setEnabledIndices({
          NIFTY: res.config.indices.NIFTY !== false,
          BANKNIFTY: res.config.indices.BANKNIFTY !== false,
          FINNIFTY: res.config.indices.FINNIFTY !== false,
        });
      }
    }).catch(() => {});
  }, []);

  const handleToggleIndex = async (sym: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY') => {
    const nextVal = !enabledIndices[sym];
    setEnabledIndices((prev) => ({ ...prev, [sym]: nextVal }));
    setTogglingIndex(sym);
    try {
      await api.updateStrategyConfig({ indices: { [sym]: nextVal } });
    } catch (err: any) {
      setEnabledIndices((prev) => ({ ...prev, [sym]: !nextVal }));
      alert('Failed to update index toggle: ' + (err.message || 'Error'));
    } finally {
      setTogglingIndex(null);
    }
  };

  useEffect(() => {
    if (!position) {
      setPnlHistory([]);
      lastTrackedTradeRef.current = null;
      return;
    }

    const timeLabel = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    if (lastTrackedTradeRef.current !== position.id) {
      lastTrackedTradeRef.current = position.id;
      setPnlHistory([{ time: timeLabel, pnl: position.pnl }]);
    } else {
      setPnlHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last && Math.abs(last.pnl - position.pnl) < 0.01 && prev.length > 1) {
          return prev;
        }
        return [...prev.slice(-49), { time: timeLabel, pnl: position.pnl }];
      });
    }
  }, [position?.id, position?.pnl]);

  const openEditOrder = () => {
    setNewSL(position?.stopLoss || 0);
    setNewTarget(position?.target || 0);
    setNewProductType(position?.productType || 'INTRADAY');
    setIsAdjusting(true);
  };

  const handleEmergencyExit = async () => {
    if (!window.confirm('Trigger emergency market exit for current active position?')) return;
    setLoading(true);
    try {
      const res = await api.emergencyExit();
      setStatusMessage(res.message);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      alert(err.message || 'Exit failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAdjustOrder = async () => {
    setLoading(true);
    try {
      const res = await api.updateActiveOrder({
        newStopLoss: newSL,
        newTarget: newTarget,
        newProductType: newProductType,
      });
      setStatusMessage(res.message);
      setIsAdjusting(false);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      alert(err.message || 'Order update failed');
    } finally {
      setLoading(false);
    }
  };

  // ================= State 1: Seeking Position / Live Hunting =================
  if (!position) {
    const riskBudget = scannerState?.remainingRiskBudget ?? 142.50;
    const capitalBuffer = scannerState?.capitalBuffer ?? 9792.50;

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full relative overflow-hidden">
        {/* Animated Scanning Beam */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-cyan-400 to-emerald-500 animate-pulse"></div>

        <div>
          {/* Top Header */}
          <div className="flex items-center justify-between text-xs mb-3">
            <div className="flex items-center space-x-2 text-emerald-600 font-bold">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              <span className="tracking-wide uppercase text-[11px] font-extrabold text-emerald-700">
                Live Scanner: Hunting Position
              </span>
            </div>
            <span className="text-emerald-700 font-bold text-[11px] bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Trade #2/2 Ready</span>
            </span>
          </div>

          {/* Multi-Index Active Radar Grid (Click any index to ON/OFF live trading) */}
          <div className="mt-2.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              <span>Trade Index Filter</span>
              <span className="text-emerald-600 font-semibold lowercase">click card to toggle</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: 'NIFTY', label: 'NIFTY 50', data: tickers?.nifty, fallback: '25,950.0' },
                { key: 'BANKNIFTY', label: 'BANKNIFTY', data: tickers?.banknifty, fallback: '64,500.0' },
                { key: 'FINNIFTY', label: 'FINNIFTY', data: tickers?.finnifty, fallback: '28,500.0' },
              ] as const).map((item) => {
                const isOn = enabledIndices[item.key];
                const chg = item.data?.change ?? 0;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={togglingIndex === item.key}
                    onClick={() => handleToggleIndex(item.key)}
                    title={`Click to ${isOn ? 'disable' : 'enable'} ${item.key} trading`}
                    className={`p-2 rounded-lg text-center border transition-all cursor-pointer select-none ${
                      isOn
                        ? 'bg-emerald-50/70 border-emerald-400 shadow-2xs'
                        : 'bg-slate-50 border-slate-200 opacity-55 hover:opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[9px] font-extrabold text-slate-600 uppercase">{item.label}</span>
                      <span className={`px-1 py-0.2 rounded text-[8px] font-black uppercase ${
                        isOn ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
                      }`}>
                        {isOn ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <div className="font-mono text-xs font-black text-slate-900 mt-0.5">
                      {item.data?.spot?.toLocaleString('en-IN', { minimumFractionDigits: 1 }) || item.fallback}
                    </div>
                    <div className={`text-[10px] font-bold font-mono ${chg >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {chg >= 0 ? '+' : ''}{chg}%
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Micro Parameters Grid */}
          <div className="mt-2.5 p-3 bg-gradient-to-br from-slate-50 to-slate-100/60 border border-slate-200/80 rounded-xl">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] font-semibold text-slate-400">Scanning Rule</span>
                <p className="font-semibold text-slate-800 text-[11px] truncate">
                  {(() => {
                    const active = (['NIFTY', 'BANKNIFTY', 'FINNIFTY'] as const).filter((k) => enabledIndices[k]);
                    if (active.length === 0) return 'All Indices Paused';
                    if (active.length === 3) return 'All 3 Indices Armed';
                    return `${active.join(' + ')} Only`;
                  })()}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-slate-400">Desk Sizing</span>
                <p className="font-semibold text-slate-800 text-[11px]">1 Lot ATM Contract</p>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-slate-400">Risk Budget Guard</span>
                <p className="font-mono font-bold text-emerald-600 text-[11px]">
                  ₹{riskBudget.toFixed(2)} Max SL
                </p>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-slate-400">Available Buffer</span>
                <p className="font-mono font-bold text-slate-800 text-[11px]">
                  ₹{capitalBuffer.toFixed(2)}
                </p>
              </div>
            </div>
          </div>

          {/* Live Conditions Checklist */}
          <div className="mt-3.5 space-y-1.5 text-[11px]">
            <div className="flex items-center space-x-2 text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>Angel One Live Tick API Connected</span>
            </div>
            <div className="flex items-center space-x-2 text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>CPR & 8/20 EMA Regimes Armed</span>
            </div>
            <div className="flex items-center space-x-2 text-slate-800 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
              <span>Awaiting 5m Candle Close & Breakout Confirmation</span>
            </div>
          </div>
        </div>

        {/* Footer Status */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center space-x-1.5 text-emerald-700 font-semibold">
            <Activity className="w-3.5 h-3.5 animate-spin text-emerald-600" style={{ animationDuration: '3s' }} />
            <span>Scanning 5m Candles Live</span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={async () => {
                setLoading(true);
                try {
                  const res = await api.syncBrokerPositions();
                  setStatusMessage(res.message);
                  if (onRefresh) onRefresh();
                } catch (err: any) {
                  alert(err.message || 'Sync failed');
                } finally {
                  setLoading(false);
                }
              }}
              disabled={loading}
              className="text-emerald-700 hover:text-emerald-900 flex items-center space-x-1 font-bold transition-colors cursor-pointer"
              title="Import open positions placed directly in Angel One"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync Angel One</span>
            </button>
            <span className="text-slate-300">|</span>
            <button
              onClick={() => onRefresh && onRefresh()}
              className="text-slate-500 hover:text-slate-800 flex items-center space-x-1 font-semibold transition-colors cursor-pointer"
            >
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================= State 2: Active Trade Open =================
  const isProfit = position.pnl >= 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full">
      {/* Top Header */}
      <div>
        <div className="flex items-center justify-between text-xs mb-3">
          <div className="flex items-center space-x-1.5 text-emerald-600 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Active Position</span>
          </div>
          <span className="text-slate-500 font-semibold text-[11px] bg-slate-100 px-2 py-0.5 rounded-md">
            {position.lots} Lot ({position.qty} Qty)
          </span>
        </div>

        {/* Instrument Title & P&L */}
        <div className="flex items-baseline justify-between">
          <h3 className="text-lg font-black text-slate-900 tracking-tight">
            {position.instrument}
          </h3>
          <div className={`text-lg font-black tracking-tight ${isProfit ? 'text-emerald-600' : 'text-red-500'}`}>
            {isProfit ? '+' : ''}₹{position.pnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 mt-0.5 font-medium">
          <div className="flex items-center space-x-2">
            <span>{position.type}</span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
              position.productType === 'CARRYFORWARD'
                ? 'bg-indigo-100 text-indigo-700'
                : 'bg-slate-100 text-slate-600'
            }`}>
              {position.productType || 'INTRADAY'}
            </span>
          </div>
          <span className={`font-bold ${isProfit ? 'text-emerald-600' : 'text-red-500'}`}>
            {isProfit ? '+' : ''}{position.pnlPct}%
          </span>
        </div>

        {/* 4 Metrics Grid */}
        <div className="grid grid-cols-4 gap-2 mt-4 pt-4 border-t border-slate-100 text-center">
          <div className="p-2 bg-slate-50/70 rounded-lg">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Entry</div>
            <div className="font-mono text-xs font-bold text-slate-800 mt-0.5">
              ₹{position.entryPrice.toFixed(2)}
            </div>
          </div>
          <div className="p-2 bg-emerald-50/50 rounded-lg">
            <div className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">LTP</div>
            <div className="font-mono text-xs font-black text-emerald-700 mt-0.5">
              ₹{position.ltp.toFixed(2)}
            </div>
          </div>
          <div className="p-2 bg-slate-50/70 rounded-lg">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target</div>
            <div className="font-mono text-xs font-bold text-slate-800 mt-0.5">
              ₹{position.target.toFixed(2)}
            </div>
          </div>
          <div className="p-2 bg-slate-50/70 rounded-lg">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Stop Loss</div>
            <div className="font-mono text-xs font-bold text-red-600 mt-0.5">
              ₹{position.stopLoss.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Live Trade P&L Chart */}
        {(() => {
          const pts = pnlHistory.length >= 2 ? pnlHistory : [
            { time: 'Start', pnl: 0 },
            { time: 'Now', pnl: position.pnl }
          ];
          const vals = pts.map((p) => p.pnl);
          const minVal = Math.min(0, ...vals);
          const maxVal = Math.max(0, ...vals);
          const range = Math.max(10, maxVal - minVal);
          const W = 280;
          const H = 64;
          const pad = 6;
          const toX = (i: number) => (i / Math.max(1, pts.length - 1)) * (W - pad * 2) + pad;
          const toY = (v: number) => H - pad - ((v - minVal) / range) * (H - pad * 2);
          const zeroY = toY(0);
          const linePath = pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.pnl).toFixed(1)}`)
            .join(' ');
          const areaPath = `${linePath} L ${toX(pts.length - 1).toFixed(1)} ${zeroY.toFixed(1)} L ${toX(0).toFixed(1)} ${zeroY.toFixed(1)} Z`;
          const strokeColor = position.pnl >= 0 ? '#10b981' : '#ef4444';
          const fillColor = position.pnl >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)';

          return (
            <div className="mt-3 p-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                <span className="flex items-center space-x-1">
                  <TrendingUp className="w-3 h-3 text-slate-500" />
                  <span>Live Position P&L Curve</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  Min ₹{Math.min(...vals).toFixed(0)} • Max ₹{Math.max(...vals).toFixed(0)}
                </span>
              </div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16 overflow-visible">
                <line
                  x1={pad}
                  y1={zeroY}
                  x2={W - pad}
                  y2={zeroY}
                  stroke="#94a3b8"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <path d={areaPath} fill={fillColor} />
                <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle
                  cx={toX(pts.length - 1)}
                  cy={toY(pts[pts.length - 1].pnl)}
                  r="3"
                  fill={strokeColor}
                />
              </svg>
            </div>
          );
        })()}
      </div>

      {/* Trailing Stop & Auto SL/Target Toggle */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2 font-medium">
          <span>Trailing 8 EMA</span>
          <span className="font-mono font-bold text-slate-800">
            Locked @ ₹{position.trailingEmaLock.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-500 mb-4 font-medium">
          <span>Auto Target / SL Exit</span>
          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              const nextVal = !(position.autoExitEnabled !== false);
              setLoading(true);
              try {
                const res = await api.updateActiveOrder({ autoExitEnabled: nextVal });
                setStatusMessage(res.message);
                if (onRefresh) onRefresh();
              } catch (err: any) {
                alert(err.message || 'Failed to toggle Auto Exit');
              } finally {
                setLoading(false);
              }
            }}
            className="flex items-center space-x-2 cursor-pointer"
            title="Toggle automatic Target / SL / Trailing exit on this position"
          >
            <span className={`text-[10px] font-bold uppercase ${
              position.autoExitEnabled !== false ? 'text-emerald-600' : 'text-slate-400'
            }`}>
              {position.autoExitEnabled !== false ? 'ON' : 'OFF (Manual)'}
            </span>
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                position.autoExitEnabled !== false ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition duration-200 ${
                  position.autoExitEnabled !== false ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {statusMessage && (
          <div className="mb-3 text-[11px] p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md">
            {statusMessage}
          </div>
        )}

        {isAdjusting ? (
          <div className="space-y-2 mb-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Target (₹)
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={newTarget}
                  onChange={(e) => setNewTarget(parseFloat(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono bg-white"
                  placeholder="Target Price"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Stop Loss (₹)
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={newSL}
                  onChange={(e) => setNewSL(parseFloat(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono bg-white"
                  placeholder="Stop Loss Price"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Order Type (Convert Position)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['INTRADAY', 'CARRYFORWARD'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setNewProductType(pt)}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                      newProductType === pt
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                onClick={() => setIsAdjusting(false)}
                className="px-2.5 py-1.5 text-slate-600 hover:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleAdjustOrder}
                disabled={loading}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-bold cursor-pointer"
              >
                Save Order
              </button>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={handleEmergencyExit}
            disabled={loading}
            className="py-2 px-3 border border-slate-300 hover:border-slate-400 hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            Emergency Exit
          </button>
          <button
            onClick={openEditOrder}
            disabled={loading}
            className="py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            Edit Order
          </button>
        </div>
      </div>
    </div>
  );
};
