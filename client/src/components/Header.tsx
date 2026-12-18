import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import type { TickerData } from '../types';
import { api } from '../services/api';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';

interface HeaderProps {
  tickers?: {
    nifty: TickerData;
    banknifty: TickerData;
    finnifty: TickerData;
  };
  paperMode: boolean;
  setPaperMode: (mode: boolean) => void;
  apiConnected?: boolean;
  realBrokerData?: any;
  liveRealTradingArmed?: boolean;
  onToggleArmRealTrading?: (armed: boolean) => void;
}

const LiveTickItem: React.FC<{
  symbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY';
  ticker?: TickerData;
  enabled: boolean;
  onToggle: (sym: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY') => void;
}> = ({ symbol, ticker, enabled, onToggle }) => {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevSpotRef = useRef<number | null>(null);

  useEffect(() => {
    if (ticker && ticker.spot !== undefined) {
      if (prevSpotRef.current !== null && prevSpotRef.current !== ticker.spot) {
        if (ticker.spot > prevSpotRef.current) {
          setFlash('up');
          const t = setTimeout(() => setFlash(null), 700);
          return () => clearTimeout(t);
        } else if (ticker.spot < prevSpotRef.current) {
          setFlash('down');
          const t = setTimeout(() => setFlash(null), 700);
          return () => clearTimeout(t);
        }
      }
      prevSpotRef.current = ticker.spot;
    }
  }, [ticker?.spot]);

  if (!ticker) return null;

  const isPositive = ticker.change >= 0;

  return (
    <div className={`flex items-center space-x-1.5 transition-opacity ${enabled ? 'opacity-100' : 'opacity-55'}`}>
      <button
        type="button"
        onClick={() => onToggle(symbol)}
        title={`Click to ${enabled ? 'disable' : 'enable'} auto-trading in ${symbol}`}
        className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
          enabled ? 'bg-emerald-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
            enabled ? 'translate-x-3' : 'translate-x-0'
          }`}
        />
      </button>
      <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-tight">
        {symbol}
      </span>
      <span
        className={`font-mono text-xs font-black transition-colors duration-200 px-1.5 py-0.5 rounded ${
          flash === 'up'
            ? 'text-emerald-600 bg-emerald-50'
            : flash === 'down'
            ? 'text-rose-600 bg-rose-50'
            : 'text-slate-900'
        }`}
      >
        {ticker.spot.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
      </span>
      <span
        className={`font-mono text-[11px] font-bold flex items-center space-x-0.5 ${
          isPositive ? 'text-emerald-600' : 'text-rose-500'
        }`}
      >
        <span>{isPositive ? '▲ +' : '▼ '}</span>
        <span>{Math.abs(ticker.change)}%</span>
      </span>
    </div>
  );
};

export const Header: React.FC<HeaderProps> = ({
  tickers,
  paperMode,
  setPaperMode,
  apiConnected = true,
  realBrokerData,
  liveRealTradingArmed = false,
  onToggleArmRealTrading,
}) => {
  const { user } = useAuth();
  const [showLiveConfirm, setShowLiveConfirm] = useState(false);
  const [enabledIndices, setEnabledIndices] = useState<{
    NIFTY: boolean;
    BANKNIFTY: boolean;
    FINNIFTY: boolean;
  }>({ NIFTY: true, BANKNIFTY: false, FINNIFTY: false });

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
    try {
      await api.updateStrategyConfig({ indices: { [sym]: nextVal } });
    } catch (err: any) {
      setEnabledIndices((prev) => ({ ...prev, [sym]: !nextVal }));
      alert('Failed to update index toggle: ' + (err.message || 'Error'));
    }
  };

  const realCash = realBrokerData?.funds?.availableCash ?? 0.00;
  const clientCode = realBrokerData?.clientCode || user?.clientCode || 'CLIENT';

  return (
    <header className="h-15 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-5 flex items-center justify-between sticky top-0 z-10">
      {/* Left: Live Session & Live Tickers */}
      <div className="flex items-center space-x-4 text-xs">
        {/* Live Session Badge (no continuous ticks, no blinking dot) */}
        <div className="flex items-center space-x-2 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200/80 text-slate-700 font-semibold shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          <span>Live Session</span>
        </div>

        <div className="h-4 w-px bg-slate-200 hidden sm:block" />

        {/* Indices Ticker */}
        {tickers ? (
          <div className="flex items-center space-x-3.5 text-slate-700 font-medium">
            <LiveTickItem symbol="NIFTY" ticker={tickers.nifty} enabled={enabledIndices.NIFTY} onToggle={handleToggleIndex} />
            <span className="text-slate-200">|</span>
            <LiveTickItem symbol="BANKNIFTY" ticker={tickers.banknifty} enabled={enabledIndices.BANKNIFTY} onToggle={handleToggleIndex} />
            <span className="text-slate-200">|</span>
            <LiveTickItem symbol="FINNIFTY" ticker={tickers.finnifty} enabled={enabledIndices.FINNIFTY} onToggle={handleToggleIndex} />
          </div>
        ) : (
          <div className="text-slate-400 font-mono text-xs flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
            <span>Connecting to Live Feed...</span>
          </div>
        )}
      </div>

      {/* Right: API Status, Real Balance, Paper/Live Toggle, Start Real Algo Button, User Pill */}
      <div className="flex items-center space-x-3">
        {/* Angel One API status */}
        <div className="hidden xl:flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 font-medium">
          <CheckCircle2 className={`w-3.5 h-3.5 ${apiConnected ? 'text-emerald-600' : 'text-slate-400'}`} />
          <span>{apiConnected ? 'SmartAPI Active' : 'Feed Offline'}</span>
        </div>

        {/* Real Cash Pill (Visible when on Live Exec) */}
        {!paperMode && (
          <div className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200/80 rounded-lg text-xs">
            <span className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-tight">Angel One Cash:</span>
            <span className="font-mono font-black text-emerald-800">
              ₹{realCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        )}

        {/* Paper / Live Toggle Switch */}
        <div className="bg-slate-100 p-0.5 rounded-lg flex items-center text-xs font-semibold">
          <button
            onClick={() => setPaperMode(true)}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              paperMode
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Paper
          </button>
          <button
            onClick={() => {
              if (paperMode) {
                setShowLiveConfirm(true);
              }
            }}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              !paperMode
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Live
          </button>
        </div>

        {/* Real-Money Algo Trading Toggle Button (When Live Mode is active) */}
        {!paperMode && (
          <div>
            {!liveRealTradingArmed ? (
              <button
                onClick={() => onToggleArmRealTrading?.(true)}
                title="Click to authorize and arm automated real-money orders via Angel One"
                className="flex items-center space-x-1.5 px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-xs font-extrabold transition-all cursor-pointer shadow-2xs"
              >
                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                <span>Start Real Algo (OFF)</span>
              </button>
            ) : (
              <button
                onClick={() => onToggleArmRealTrading?.(false)}
                title="Real-money algo active! Click to safely disarm and stop real orders"
                className="flex items-center space-x-1.5 px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
              >
                <span className="w-2 h-2 rounded-full bg-white"></span>
                <span>Real Algo: ARMED &amp; LIVE</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Mode Confirmation Popup */}
      {showLiveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Switch to Live Trading (Angel One)
                </h3>
              </div>
              <button
                onClick={() => setShowLiveConfirm(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Your terminal will connect to your <strong className="text-slate-900">Angel One ({clientCode})</strong> account, and trades will be executed automatically as per the <strong className="text-slate-900">rules and strategy you have selected</strong>.
              </p>
              <p className="text-slate-500">
                Automated execution will remain active until you manually turn it off or switch back to Paper mode.
              </p>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2.5">
              <button
                type="button"
                onClick={() => setShowLiveConfirm(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLiveConfirm(false);
                  setPaperMode(false);
                }}
                className="px-4 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Connect &amp; Enable Live
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
