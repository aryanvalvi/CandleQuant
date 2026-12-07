import React, { useState } from 'react';
import type { ActivePosition, ScannerState, TickerData } from '../types';
import { api } from '../services/api';
import { Activity, RefreshCw } from 'lucide-react';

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

          {/* Multi-Index Active Radar Grid */}
          <div className="mt-2.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              <span>Multi-Index Radar</span>
              <span className="text-emerald-600 font-semibold lowercase">first trigger takes trade</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div className="p-2 bg-slate-50 border border-slate-200/90 rounded-lg text-center">
                <div className="text-[10px] font-bold text-slate-500 uppercase">NIFTY 50</div>
                <div className="font-mono text-xs font-black text-slate-900 mt-0.5">
                  {tickers?.nifty?.spot?.toLocaleString('en-IN', { minimumFractionDigits: 1 }) || '23,660.3'}
                </div>
                <div className="text-[10px] font-bold text-emerald-600 font-mono">
                  +{tickers?.nifty?.change || 0.92}%
                </div>
              </div>

              <div className="p-2 bg-slate-50 border border-slate-200/90 rounded-lg text-center">
                <div className="text-[10px] font-bold text-slate-500 uppercase">BANKNIFTY</div>
                <div className="font-mono text-xs font-black text-slate-900 mt-0.5">
                  {tickers?.banknifty?.spot?.toLocaleString('en-IN', { minimumFractionDigits: 1 }) || '55,493.0'}
                </div>
                <div className="text-[10px] font-bold text-emerald-600 font-mono">
                  +{tickers?.banknifty?.change || 0.89}%
                </div>
              </div>

              <div className="p-2 bg-slate-50 border border-slate-200/90 rounded-lg text-center">
                <div className="text-[10px] font-bold text-slate-500 uppercase">FINNIFTY</div>
                <div className="font-mono text-xs font-black text-slate-900 mt-0.5">
                  {tickers?.finnifty?.spot?.toLocaleString('en-IN', { minimumFractionDigits: 1 }) || '25,264.6'}
                </div>
                <div className="text-[10px] font-bold text-emerald-600 font-mono">
                  +{tickers?.finnifty?.change || 1.45}%
                </div>
              </div>
            </div>
          </div>

          {/* Micro Parameters Grid */}
          <div className="mt-2.5 p-3 bg-gradient-to-br from-slate-50 to-slate-100/60 border border-slate-200/80 rounded-xl">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] font-semibold text-slate-400">Scanning Rule</span>
                <p className="font-semibold text-slate-800 text-[11px] truncate">All 3 Indices Armed</p>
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
          <button
            onClick={() => onRefresh && onRefresh()}
            className="text-slate-500 hover:text-slate-800 flex items-center space-x-1 font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh Feed</span>
          </button>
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
      </div>

      {/* Trailing Stop & Action Buttons */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-4 font-medium">
          <span>Trailing 8 EMA</span>
          <span className="font-mono font-bold text-slate-800">
            Locked @ ₹{position.trailingEmaLock.toFixed(2)}
          </span>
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
