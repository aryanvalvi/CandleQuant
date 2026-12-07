import React, { useState, useEffect, useRef } from 'react';
import type { KPIOverview } from '../types';

interface MetricCardsProps {
  kpis: KPIOverview;
  paperMode?: boolean;
  realBrokerData?: any;
}

const LiveFlashingValue: React.FC<{ value: number; prefix?: string; suffix?: string; isCurrency?: boolean }> = ({
  value,
  prefix = '',
  suffix = '',
  isCurrency = true,
}) => {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevValRef = useRef<number>(value);

  useEffect(() => {
    if (prevValRef.current !== value) {
      if (value > prevValRef.current) {
        setFlash('up');
        const t = setTimeout(() => setFlash(null), 700);
        return () => clearTimeout(t);
      } else if (value < prevValRef.current) {
        setFlash('down');
        const t = setTimeout(() => setFlash(null), 700);
        return () => clearTimeout(t);
      }
      prevValRef.current = value;
    }
  }, [value]);

  const isProfit = value >= 0;

  return (
    <span
      className={`font-mono transition-colors duration-200 inline-block px-1 rounded ${
        flash === 'up'
          ? 'text-emerald-600 bg-emerald-50'
          : flash === 'down'
          ? 'text-rose-600 bg-rose-50'
          : ''
      }`}
    >
      {prefix}
      {isCurrency
        ? `${isProfit ? '+' : ''}₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        : value}
      {suffix}
    </span>
  );
};

export const MetricCards: React.FC<MetricCardsProps> = ({ kpis, paperMode = true, realBrokerData }) => {
  const isPaper = paperMode !== false;
  const totalCap = isPaper ? (kpis.capitalAllocation.totalCapital || 1) : (realBrokerData?.funds?.netFunds || 1);
  const availMargin = isPaper ? (kpis.capitalAllocation.availableMargin || 0) : (realBrokerData?.funds?.availableCash || 0);
  const availPct = Math.min(100, Math.max(0, (availMargin / Math.max(1, totalCap)) * 100));

  const hasActive = kpis.sessionPnl.hasActivePosition;
  const currentSessionPnl = hasActive
    ? (kpis.sessionPnl.totalLivePnl ?? kpis.sessionPnl.realizedPnl)
    : kpis.sessionPnl.realizedPnl;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Total Capital Allocation (Switches dynamically between Paper Sim and Real Angel One Account) */}
      <div className={`border rounded-xl p-5 shadow-2xs flex flex-col justify-between ${
        isPaper ? 'bg-white border-slate-200' : 'bg-gradient-to-br from-white to-emerald-50/30 border-emerald-300'
      }`}>
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1.5">
            <span className="font-bold text-slate-700">
              {isPaper ? 'Paper Capital Allocation' : 'Angel One Real Funds'}
            </span>
            {isPaper ? (
              <span
                className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                  kpis.capitalAllocation.roiPct >= 0
                    ? 'text-emerald-700 bg-emerald-50'
                    : 'text-red-700 bg-red-50'
                }`}
              >
                {kpis.capitalAllocation.roiPct >= 0 ? '+' : ''}
                {kpis.capitalAllocation.roiPct}% ROI
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md font-bold text-[10px] text-emerald-800 bg-emerald-100 border border-emerald-300">
                {realBrokerData?.clientCode || 'CLIENT'} • F&O
              </span>
            )}
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            ₹{isPaper
              ? kpis.capitalAllocation.totalCapital.toLocaleString('en-IN', { minimumFractionDigits: 2 })
              : (realBrokerData?.funds?.availableCash ?? 0.00).toLocaleString('en-IN', { minimumFractionDigits: 2 })
            }
          </div>
          <div className="text-xs text-slate-400 mt-1 font-medium">
            {isPaper ? (
              <>Base: ₹{kpis.capitalAllocation.baseCapital.toLocaleString('en-IN')} • Paper Simulation Desk</>
            ) : (
              <>Client: {realBrokerData?.clientCode || 'CLIENT'} ({realBrokerData?.name || 'Trader'})</>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100">
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mb-2">
            <div
              className={`${isPaper ? 'bg-emerald-500' : 'bg-emerald-600'} h-full rounded-full transition-all`}
              style={{ width: `${availPct}%` }}
            ></div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            {isPaper ? (
              <>
                <span>Avail: ₹{kpis.capitalAllocation.availableMargin.toLocaleString('en-IN')}</span>
                <span>In Trade: ₹{kpis.capitalAllocation.inTradeMargin.toLocaleString('en-IN')}</span>
              </>
            ) : (
              <>
                <span>Net Funds: ₹{(realBrokerData?.funds?.netFunds ?? 0).toLocaleString('en-IN')}</span>
                <span>Utilised: ₹{(realBrokerData?.funds?.utilisedDebits ?? 0).toLocaleString('en-IN')}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Session P&L (Continuous Live Stream) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1.5">
            <span className="flex items-center space-x-1.5">
              <span>{hasActive ? 'Session Live P&L' : 'Session Realized P&L'}</span>
              {hasActive && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              )}
            </span>
            <span
              className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded ${
                hasActive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {hasActive ? 'Live Ticking' : kpis.sessionPnl.settlement}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div
              className={`text-2xl font-black tracking-tight ${
                currentSessionPnl >= 0 ? 'text-emerald-600' : 'text-red-500'
              }`}
            >
              <LiveFlashingValue value={currentSessionPnl} />
            </div>
            {/* Sparkline */}
            <svg className="w-16 h-8 overflow-visible" viewBox="0 0 60 25">
              <path
                d="M 0,22 Q 15,20 25,12 T 45,8 T 60,2"
                fill="none"
                stroke={currentSessionPnl >= 0 ? '#10b981' : '#ef4444'}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div
            className={`text-xs font-semibold mt-1 ${
              kpis.sessionPnl.sessionYieldPct >= 0 ? 'text-emerald-600' : 'text-red-500'
            }`}
          >
            {kpis.sessionPnl.sessionYieldPct >= 0 ? '+' : ''}
            {kpis.sessionPnl.sessionYieldPct}% Session Yield
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
          {hasActive ? (
            <>
              <span>Booked: ₹{kpis.sessionPnl.realizedPnl.toLocaleString('en-IN')}</span>
              <span className="font-semibold text-emerald-600">
                Floating: {kpis.sessionPnl.floatingPnl && kpis.sessionPnl.floatingPnl >= 0 ? '+' : ''}₹{kpis.sessionPnl.floatingPnl || 0}
              </span>
            </>
          ) : (
            <>
              <span>Gross: ₹{kpis.sessionPnl.grossPnl.toLocaleString('en-IN')}</span>
              <span>Charges: ₹{kpis.sessionPnl.charges}</span>
            </>
          )}
        </div>
      </div>

      {/* 3. Win Rate & Efficiency */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1.5">
            <span>Win Rate & Efficiency</span>
            <span className="text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md font-bold text-[11px]">
              PF {kpis.winRateEfficiency.profitFactor}
            </span>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-black text-slate-900 tracking-tight font-mono">
              {kpis.winRateEfficiency.winRatePct}%
            </span>
            <span className="text-xs text-slate-400 font-medium">
              ({kpis.winRateEfficiency.wins} Wins / {kpis.winRateEfficiency.losses} Losses)
            </span>
          </div>
          <div className="text-xs text-slate-400 mt-1 font-medium">
            Total Trades Today: {kpis.winRateEfficiency.totalTrades} Trades
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
          <span>Max DD: <strong className="text-slate-800">{kpis.winRateEfficiency.maxDrawdownPct}%</strong></span>
          <span>Ceiling: &lt;{kpis.winRateEfficiency.drawdownCeilingPct}%</span>
        </div>
      </div>

      {/* 4. Greeks Alpha Shield */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-1.5">
            <span>Greeks Alpha Shield</span>
            <span className="font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-bold text-[11px]">
              Δ {kpis.greeksAlphaShield.delta}
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            +₹{kpis.greeksAlphaShield.netAdvantage.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-medium">
            Options Net Advantage (Gamma vs Theta)
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
          <span>IV Skew: {kpis.greeksAlphaShield.ivSkew}%</span>
          <span className="text-emerald-600 font-semibold">{kpis.greeksAlphaShield.vegaStatus}</span>
        </div>
      </div>
    </div>
  );
};
