import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { MetricCards } from './components/MetricCards';
import { EquityChart } from './components/EquityChart';
import { LiveMarketChart } from './components/LiveMarketChart';
import { ActivePositionCard } from './components/ActivePositionCard';
import { SessionPnlBarChart } from './components/SessionPnlBarChart';
import { StrategyMatrixWidget } from './components/StrategyMatrixWidget';
import { LiveSignalFeed } from './components/LiveSignalFeed';
import { TradeAuditLogs } from './components/TradeAuditLogs';
import { AuthModal } from './components/AuthModal';
import { GreeksAndRiskView } from './views/GreeksAndRiskView';
import { StrategyMatrixView } from './views/StrategyMatrixView';
import { BacktestAuditView } from './views/BacktestAuditView';
import { AdvancePaperTradingView } from './views/AdvancePaperTradingView';
import { SettingsView } from './views/SettingsView';
import { StrategyBuilder } from './components/StrategyBuilder';
import { api } from './services/api';
import { marketSocket } from './services/marketSocket';

const MainTerminal: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const [currentTab, setCurrentTab] = useState<string>('overview');
  const [overviewChartMode, setOverviewChartMode] = useState<'candlestick' | 'equity'>('candlestick');
  const [paperMode, setPaperMode] = useState<boolean>(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [realBrokerData, setRealBrokerData] = useState<any>(null);
  const [liveRealTradingArmed, setLiveRealTradingArmed] = useState<boolean>(false);

  const fetchRealAccount = async () => {
    try {
      const res = await api.getRealBrokerAccount();
      if (res.success && res.data) {
        setRealBrokerData(res.data);
        setLiveRealTradingArmed(res.data.liveRealTradingArmed || false);
      }
    } catch (e) {}
  };

  const handleToggleExecutionMode = async (newMode: boolean) => {
    try {
      setPaperMode(newMode);
      await api.setExecutionMode(newMode ? 'paper' : 'live', false);
      if (!newMode) {
        await fetchRealAccount();
      }
      fetchDashboard();
    } catch (e) {
      console.error('Failed to update execution mode:', e);
    }
  };

  const handleArmRealTrading = async (armed: boolean) => {
    if (armed) {
      const realCash = realBrokerData?.funds?.availableCash ?? 0.00;
      const client = realBrokerData?.clientCode || 'CLIENT';
      const name = realBrokerData?.name || 'ARYAN JASAVANT VALVI';

      const confirmed = window.confirm(
        `🚨 CRITICAL CONFIRMATION: ARM REAL-MONEY ALGO TRADING\n\n` +
        `Client Code: ${client}\n` +
        `Account Holder: ${name}\n` +
        `Available Broker Cash: ₹${realCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n\n` +
        `When armed, all 5-minute candle breakout and 8 EMA bounce signals will place REAL ORDERS on NSE F&O using your Angel One trading balance.\n\n` +
        `Do you authorize the algo engine to place REAL-MONEY orders?`
      );
      if (!confirmed) return;
    }

    try {
      setLiveRealTradingArmed(armed);
      await api.setExecutionMode('live', armed);
      await fetchRealAccount();
      fetchDashboard();
    } catch (e) {
      console.error('Failed to arm real trading:', e);
    }
  };

  const fetchDashboard = async () => {
    try {
      const res = await api.getDashboardOverview();
      if (res.success && res.data) {
        setDashboardData(res.data);
        if (res.data.paperMode !== undefined) {
          setPaperMode(res.data.paperMode);
        }
        if (res.data.liveRealTradingArmed !== undefined) {
          setLiveRealTradingArmed(res.data.liveRealTradingArmed);
        }
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    }
  };

  useEffect(() => {
    if (user) {
      fetchDashboard();
      fetchRealAccount();

      // Connect to WebSocket for real-time live market ticks
      marketSocket.connect();

      const unsubscribeTick = marketSocket.onTick(({ symbol, quote }) => {
        const symKey = symbol.toLowerCase();
        setDashboardData((prev: any) => {
          if (!prev) return prev;
          return {
            ...prev,
            tickers: {
              ...prev.tickers,
              [symKey]: {
                ...prev.tickers?.[symKey],
                ...quote
              }
            }
          };
        });
      });

      const unsubscribeSnapshot = marketSocket.onSnapshot((quotes) => {
        setDashboardData((prev: any) => {
          if (!prev) return prev;
          const updatedTickers = { ...prev.tickers };
          if (quotes.NIFTY) updatedTickers.nifty = { ...updatedTickers.nifty, ...quotes.NIFTY };
          if (quotes.BANKNIFTY) updatedTickers.banknifty = { ...updatedTickers.banknifty, ...quotes.BANKNIFTY };
          if (quotes.FINNIFTY) updatedTickers.finnifty = { ...updatedTickers.finnifty, ...quotes.FINNIFTY };
          return {
            ...prev,
            tickers: updatedTickers
          };
        });
      });

      const dashInterval = setInterval(fetchDashboard, 8000);

      // Periodic P&L and Position sync (every 5s, completely light)
      const tickerInterval = setInterval(async () => {
        try {
          const res = await api.getTickers();
          if (res.success) {
            setDashboardData((prev: any) => {
              if (!prev) return prev;
              
              const updatedKpis = { ...prev.kpis };
              if (res.livePnl && updatedKpis.sessionPnl) {
                updatedKpis.sessionPnl = {
                  ...updatedKpis.sessionPnl,
                  realizedPnl: res.livePnl.realizedPnl,
                  floatingPnl: res.livePnl.floatingPnl,
                  totalLivePnl: res.livePnl.totalLivePnl,
                  hasActivePosition: res.livePnl.hasActivePosition,
                };
                if (updatedKpis.capitalAllocation) {
                  if (res.livePnl.totalCapital !== undefined) {
                    updatedKpis.capitalAllocation.totalCapital = res.livePnl.totalCapital;
                    updatedKpis.capitalAllocation.roiPct = res.livePnl.roiPct;
                  }
                }
              }

              let updatedLogs = prev.tradeAuditLogs;
              if (res.activePosition && prev.tradeAuditLogs) {
                updatedLogs = prev.tradeAuditLogs.map((log: any) => {
                  if (log.status === 'Open (Live)' || log.tradeId === res.activePosition.id) {
                    return {
                      ...log,
                      netPnl: res.activePosition.pnl,
                      ltp: res.activePosition.ltp,
                      status: 'Open (Live)',
                    };
                  }
                  return log;
                });
              }

              return {
                ...prev,
                activePosition: res.activePosition !== undefined ? res.activePosition : prev.activePosition,
                kpis: updatedKpis,
                tradeAuditLogs: updatedLogs,
              };
            });
          }
        } catch (e) {}
      }, 5000);

      return () => {
        clearInterval(dashInterval);
        clearInterval(tickerInterval);
        unsubscribeTick();
        unsubscribeSnapshot();
      };
    }
  }, [user]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white text-xs font-mono">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span>INITIALIZING CANDLEQUANT CORE...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthModal isOpen={true} />;
  }

  const kpis = dashboardData?.kpis;
  const equityCurve = dashboardData?.equityCurve;
  const activePosition = dashboardData?.activePosition;
  const sessionPnlHistory = dashboardData?.sessionPnlHistory;
  const strategyMatrix = dashboardData?.strategyMatrix;
  const signalFeed = dashboardData?.signalFeed;
  const tradeAuditLogs = dashboardData?.tradeAuditLogs;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-900 font-sans antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        systemLatency={dashboardData?.systemLatency || '0.84ms'}
        routerStatus={dashboardData?.routerStatus || 'Active'}
        realBrokerData={realBrokerData}
        apiConnected={dashboardData?.apiConnected}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          tickers={dashboardData?.tickers}
          paperMode={paperMode}
          setPaperMode={handleToggleExecutionMode}
          apiConnected={dashboardData?.apiConnected}
          realBrokerData={realBrokerData}
          liveRealTradingArmed={liveRealTradingArmed}
          onToggleArmRealTrading={handleArmRealTrading}
        />

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {currentTab === 'overview' && (
            <>
              {/* 1. Top 4 Metric Cards */}
              {kpis && <MetricCards kpis={kpis} paperMode={paperMode} realBrokerData={realBrokerData} />}

              {/* 2. Middle Row: Live Market Candlestick Chart / Cumulative Equity Curve & Active Position Card */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => setOverviewChartMode('candlestick')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 ${
                          overviewChartMode === 'candlestick'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                        <span>Live Candlestick Chart (5m Intraday)</span>
                      </button>
                      <button
                        onClick={() => setOverviewChartMode('equity')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          overviewChartMode === 'equity'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        Cumulative Equity Curve
                      </button>
                    </div>
                  </div>

                  {overviewChartMode === 'candlestick' ? (
                    <LiveMarketChart externalTicker={dashboardData?.tickers} />
                  ) : (
                    equityCurve && (
                      <EquityChart
                        periods={equityCurve.periods}
                        hwm={equityCurve.hwm}
                        strategyReturnPct={equityCurve.strategyReturnPct}
                        niftyReturnPct={equityCurve.niftyReturnPct}
                      />
                    )
                  )}
                </div>
                <div className="lg:col-span-1">
                  <ActivePositionCard
                    position={activePosition || null}
                    onRefresh={fetchDashboard}
                    scannerState={dashboardData?.scannerState}
                    tickers={dashboardData?.tickers}
                  />
                </div>
              </div>

              {/* 3. Lower Middle Row: 15-Day P&L, Strategy Matrix, Live Signal Feed */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  {sessionPnlHistory && (
                    <SessionPnlBarChart
                      record={sessionPnlHistory.record}
                      avgPnl={sessionPnlHistory.avgPnl}
                      sharpeRatio={sessionPnlHistory.sharpeRatio}
                      days={sessionPnlHistory.days}
                    />
                  )}
                </div>
                <div>
                  <StrategyMatrixWidget
                    strategies={strategyMatrix}
                    onViewAll={() => setCurrentTab('strategy-matrix')}
                  />
                </div>
                <div>
                  <LiveSignalFeed signals={signalFeed} />
                </div>
              </div>

              {/* 4. Bottom Row: Trade Audit Logs */}
              <TradeAuditLogs logs={tradeAuditLogs} />
            </>
          )}

          {currentTab === 'advance-paper' && <AdvancePaperTradingView />}

          {currentTab === 'strategy-builder' && <StrategyBuilder />}

          {currentTab === 'greeks-risk' && <GreeksAndRiskView />}

          {currentTab === 'strategy-matrix' && <StrategyMatrixView />}

          {currentTab === 'backtests' && <BacktestAuditView />}

          {currentTab === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <MainTerminal />
    </AuthProvider>
  );
}
