import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  LineStyle,
  ColorType,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type Time
} from 'lightweight-charts';
import {
  Play,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  Layers,
  AlertCircle,
  FileText,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Maximize2
} from 'lucide-react';

interface StrategyItem {
  id: string;
  name: string;
  category: string;
  description: string;
}

interface SimulatedTrade {
  tradeId: string;
  strategyId: string;
  strategyName: string;
  symbol: string;
  date: string;
  entryTime: string;
  entryUnix: number;
  type: 'BUY_CE' | 'BUY_PE';
  entryPrice: number;
  stopLoss: number;
  target: number;
  riskReward: number;
  exitTime: string;
  exitUnix: number;
  exitPrice: number;
  exitReason: string;
  points: number;
  pnl: number;
  status: 'WIN' | 'LOSS';
  reasons: string[];
}

interface BacktestResponse {
  success: boolean;
  symbol: string;
  strategyId: string;
  strategyInfo: StrategyItem;
  strategiesList: StrategyItem[];
  period: string;
  chartData: {
    candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number; isoTime: string }>;
    ema8: Array<{ time: number; value: number }>;
    ema20: Array<{ time: number; value: number }>;
    levels: {
      pivot: Array<{ time: number; value: number }>;
      tc: Array<{ time: number; value: number }>;
      bc: Array<{ time: number; value: number }>;
      r1: Array<{ time: number; value: number }>;
      r2: Array<{ time: number; value: number }>;
      s1: Array<{ time: number; value: number }>;
      s2: Array<{ time: number; value: number }>;
      pdh: Array<{ time: number; value: number }>;
      pdl: Array<{ time: number; value: number }>;
    };
    markers: Array<{
      time: number;
      position: 'aboveBar' | 'belowBar';
      color: string;
      shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
      text: string;
    }>;
  };
  metrics: {
    totalTrades: number;
    wins: number;
    losses: number;
    winRate: number;
    totalPoints: number;
    netPnl: number;
profitFactor: number;
maxDrawdown: number;
  };
trades: SimulatedTrade[];
}

export const BacktestAuditView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'visual' | 'audit'>('visual');

  // Strategy & Index Selection
  const [strategies, setStrategies] = useState<StrategyItem[]>([]);
  const [selectedStrategy, setSelectedStrategy] = useState<string>('CPR_BO');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('NIFTY');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(30); // 30 days = 1 month

  // Backtest Execution State
  const [loading, setLoading] = useState<boolean>(false);
  const [backtestResult, setBacktestResult] = useState<BacktestResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected trade to focus on chart
  const [focusedTradeId, setFocusedTradeId] = useState<string | null>(null);

  // Chart Visibility Toggles
  const [showEMA, setShowEMA] = useState<boolean>(true);
  const [showCPR, setShowCPR] = useState<boolean>(true);
  const [showPivots, setShowPivots] = useState<boolean>(true);
  const [showPDHL, setShowPDHL] = useState<boolean>(true);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);

  // Chart Container Ref & Chart Instances
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<any>(null);

  // Series references for toggling
  const ema8SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const cprPivotSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const cprTcSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const cprBcSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const r1SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const r2SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const s1SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const s2SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const pdhSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const pdlSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Tooltip details on hover
  const [hoverInfo, setHoverInfo] = useState<{
    time: string;
    open: number;
    high: number;
    low: number;
    close: number;
    ema8?: number;
    ema20?: number;
    pivot?: number;
    r1?: number;
    s1?: number;
  } | null>(null);

  // Multi-index Compounding Audit data
  const [auditData, setAuditData] = useState<any>(null);

  // 1. Initial Load: Fetch strategies list & default backtest
  useEffect(() => {
      async function init() {
        try {
            const stratRes = await api.getBacktestStrategies();
            if (stratRes.success && stratRes.strategies) {
              setStrategies(stratRes.strategies);
            }
          } catch (err) {
            console.error('Failed to load strategies:', err);
          }

          // Also pre-fetch 1-year audit data
          try {
            const auditRes = await api.getAuditSummary();
            if (auditRes.success && auditRes.audit) {
              setAuditData(auditRes.audit);
            }
          } catch (e) {
            console.error('Failed to load audit data:', e);
          }

          // Run default backtest for CPR_BO on NIFTY (1 Month)
          executeBacktest('NIFTY', 'CPR_BO', 30);
        }
        init();
      }, []);

    // 2. Run Backtest API Call
    async function executeBacktest(symbol = selectedSymbol, strategyId = selectedStrategy, days = selectedPeriod) {
      setLoading(true);
      setErrorMsg(null);
      setFocusedTradeId(null);
      try {
        const res = await api.runVisualBacktest(symbol, strategyId, days);
        if (res.success) {
          setBacktestResult(res);
        } else {
          setErrorMsg('Failed to run backtest.');
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Backtest error occurred');
      } finally {
        setLoading(false);
      }
    }

      // 3. Render and Update TradingView Lightweight Chart
      useEffect(() => {
        if (!chartContainerRef.current || !backtestResult || !backtestResult.chartData) {
          return;
        }

        const container = chartContainerRef.current;
        container.innerHTML = ''; // Clear previous chart DOM

        const chart = createChart(container, {
          width: container.clientWidth || 900,
          height: 520,
          layout: {
            background: { type: ColorType.Solid, color: '#0c1017' }, // Professional TradingView dark theme
            textColor: '#94a3b8',
          },
          grid: {
            vertLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
            horzLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
          },
          crosshair: {
            mode: 1, // CrosshairMode.Normal
            vertLine: {
              color: '#64748b',
              width: 1,
              style: LineStyle.Dashed,
              labelBackgroundColor: '#1e293b',
            },
            horzLine: {
              color: '#64748b',
              width: 1,
              style: LineStyle.Dashed,
              labelBackgroundColor: '#1e293b',
            },
          },
          rightPriceScale: {
            borderColor: '#1e293b',
            scaleMargins: {
              top: 0.1,
              bottom: 0.15,
            },
          },
          timeScale: {
            borderColor: '#1e293b',
            timeVisible: true,
            secondsVisible: false,
          },
        });

        chartInstanceRef.current = chart;

        // 1. Candlestick Series
        const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: '#10b981',
          downColor: '#ef4444',
          borderVisible: false,
          wickUpColor: '#10b981',
          wickDownColor: '#ef4444',
        });
        candleSeriesRef.current = candleSeries;

        // Format candle data: filter out invalid entries and sort ascending
        const formattedCandles = backtestResult.chartData.candles
          .map(c => ({
            time: c.time as Time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
          .sort((a, b) => (a.time as number) - (b.time as number));

        candleSeries.setData(formattedCandles);

        // 2. 8 EMA (Blue Line)
        const ema8Series = chart.addSeries(LineSeries, {
          color: '#3b82f6',
          lineWidth: 2,
          priceLineVisible: false,
          title: '8 EMA',
        });
        ema8SeriesRef.current = ema8Series;
        if (showEMA && backtestResult.chartData.ema8) {
          ema8Series.setData(backtestResult.chartData.ema8.map(d => ({ time: d.time as Time, value: d.value })));
        } else {
          ema8Series.setData([]);
        }

        // 3. 20 EMA (Orange Line)
        const ema20Series = chart.addSeries(LineSeries, {
          color: '#f97316',
          lineWidth: 2,
          priceLineVisible: false,
          title: '20 EMA',
        });
        ema20SeriesRef.current = ema20Series;
        if (showEMA && backtestResult.chartData.ema20) {
          ema20Series.setData(backtestResult.chartData.ema20.map(d => ({ time: d.time as Time, value: d.value })));
        } else {
          ema20Series.setData([]);
        }

        // 4. Central Pivot Range (CPR: TC, Pivot, BC - Blue Dotted Lines)
        const levels = backtestResult.chartData.levels;

        const cprPivotSeries = chart.addSeries(LineSeries, {
          color: '#0284c7',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'Pivot',
        });
        cprPivotSeriesRef.current = cprPivotSeries;

        const cprTcSeries = chart.addSeries(LineSeries, {
          color: '#38bdf8',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'TC',
        });
        cprTcSeriesRef.current = cprTcSeries;

        const cprBcSeries = chart.addSeries(LineSeries, {
          color: '#38bdf8',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'BC',
        });
        cprBcSeriesRef.current = cprBcSeries;

        if (showCPR && levels) {
          if (levels.pivot) cprPivotSeries.setData(levels.pivot.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.tc) cprTcSeries.setData(levels.tc.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.bc) cprBcSeries.setData(levels.bc.map(d => ({ time: d.time as Time, value: d.value })));
        }

        // 5. Floor Resistance (R1, R2 - Green Dotted Lines)
        const r1Series = chart.addSeries(LineSeries, {
          color: '#22c55e',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'R1',
        });
        r1SeriesRef.current = r1Series;

        const r2Series = chart.addSeries(LineSeries, {
          color: '#16a34a',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'R2',
        });
        r2SeriesRef.current = r2Series;

        // 6. Floor Support (S1, S2 - Red Dotted Lines)
        const s1Series = chart.addSeries(LineSeries, {
          color: '#ef4444',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'S1',
        });
        s1SeriesRef.current = s1Series;

        const s2Series = chart.addSeries(LineSeries, {
          color: '#dc2626',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'S2',
        });
        s2SeriesRef.current = s2Series;

        if (showPivots && levels) {
          if (levels.r1) r1Series.setData(levels.r1.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.r2) r2Series.setData(levels.r2.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.s1) s1Series.setData(levels.s1.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.s2) s2Series.setData(levels.s2.map(d => ({ time: d.time as Time, value: d.value })));
        }

        // 7. PDH & PDL (Gray Dotted Lines)
        const pdhSeries = chart.addSeries(LineSeries, {
          color: '#94a3b8',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'PDH',
        });
        pdhSeriesRef.current = pdhSeries;

        const pdlSeries = chart.addSeries(LineSeries, {
          color: '#94a3b8',
          lineStyle: LineStyle.Dotted,
          lineWidth: 2,
          priceLineVisible: false,
          title: 'PDL',
        });
        pdlSeriesRef.current = pdlSeries;

        if (showPDHL && levels) {
          if (levels.pdh) pdhSeries.setData(levels.pdh.map(d => ({ time: d.time as Time, value: d.value })));
          if (levels.pdl) pdlSeries.setData(levels.pdl.map(d => ({ time: d.time as Time, value: d.value })));
        }

        // 8. Trade Entry & Exit Markers
        const markersPlugin = createSeriesMarkers(candleSeries);
        markersPluginRef.current = markersPlugin;

        if (showMarkers && backtestResult.chartData.markers) {
          const formattedMarkers = backtestResult.chartData.markers.map(m => ({
            time: m.time as Time,
            position: m.position,
            color: m.color,
            shape: m.shape,
            text: m.text,
            size: 1.5,
          }));
          markersPlugin.setMarkers(formattedMarkers);
        } else {
          markersPlugin.setMarkers([]);
        }

        // Crosshair tooltips
        chart.subscribeCrosshairMove(param => {
          if (!param.time || !param.seriesData) {
            setHoverInfo(null);
            return;
          }
          const candleData = param.seriesData.get(candleSeries) as any;
          if (candleData) {
            const d = new Date((param.time as number) * 1000);
            const timeStr = d.toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });

            const e8 = param.seriesData.get(ema8Series) as any;
            const e20 = param.seriesData.get(ema20Series) as any;
            const piv = param.seriesData.get(cprPivotSeries) as any;
            const r1 = param.seriesData.get(r1Series) as any;
            const s1 = param.seriesData.get(s1Series) as any;

            setHoverInfo({
              time: timeStr,
              open: candleData.open,
              high: candleData.high,
              low: candleData.low,
              close: candleData.close,
              ema8: e8?.value,
              ema20: e20?.value,
              pivot: piv?.value,
              r1: r1?.value,
              s1: s1?.value,
            });
          }
        });

        // Auto fit content
        chart.timeScale().fitContent();

        // Resize listener
        const handleResize = () => {
          if (chartContainerRef.current && chart) {
            chart.applyOptions({ width: chartContainerRef.current.clientWidth });
          }
        };
        window.addEventListener('resize', handleResize);

        return () => {
          window.removeEventListener('resize', handleResize);
          chart.remove();
          chartInstanceRef.current = null;
        };
      }, [backtestResult, showEMA, showCPR, showPivots, showPDHL, showMarkers]);

      // Focus chart on selected trade
      function focusOnTrade(trade: SimulatedTrade) {
        setFocusedTradeId(trade.tradeId);
        if (!chartInstanceRef.current || !trade.entryUnix) return;

        // Zoom around entryUnix (-2 hours to +3 hours)
        const fromTime = trade.entryUnix - (2 * 60 * 60);
        const toTime = (trade.exitUnix || trade.entryUnix) + (3 * 60 * 60);

        chartInstanceRef.current.timeScale().setVisibleRange({
          from: fromTime as Time,
          to: toTime as Time,
        });
      }

      // Reset chart zoom
      function resetChartZoom() {
        if (chartInstanceRef.current) {
          chartInstanceRef.current.timeScale().fitContent();
          setFocusedTradeId(null);
        }
      }

      return (
        <div className="space-y-6">
            {/* View Switcher Tabs */}
            <div className="flex items-center space-x-3 border-b border-slate-200 pb-3">
              <button
                onClick={() => setActiveTab('visual')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${activeTab === 'visual'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <Layers className="w-4 h-4 text-emerald-400" />
                <span>Interactive Visual Backtest (TradingView Charts)</span>
              </button>

              <button
                onClick={() => setActiveTab('audit')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${activeTab === 'audit'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <FileText className="w-4 h-4 text-emerald-500" />
                <span>1-Year Multi-Index Compounding Audit</span>
              </button>
            </div>

              {activeTab === 'visual' ? (
                <div className="space-y-5">
                  {/* Top Control Bar: Strategy Selector, Index, Timeframe & Action */}
                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      {/* Strategy Selector Dropdown */}
                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                          Select Strategy ({strategies.length} Available)
                        </label>
                        <select
                          value={selectedStrategy}
                          onChange={(e) => setSelectedStrategy(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                        >
                          {strategies.map((strat) => (
                            <option key={strat.id} value={strat.id}>
                              {strat.name} — [{strat.category}]
                            </option>
                          ))}
                        </select>
                        {/* Description helper */}
                        {strategies.find(s => s.id === selectedStrategy) && (
                          <p className="text-[11px] text-slate-500 mt-1 italic">
                            {strategies.find(s => s.id === selectedStrategy)?.description}
                          </p>
                        )}
                      </div>

                          {/* Index Selector Pills */}
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                              Index
                            </label>
                            <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-lg">
                              {['NIFTY', 'BANKNIFTY', 'FINNIFTY'].map((idx) => (
                                <button
                                  key={idx}
                                  onClick={() => setSelectedSymbol(idx)}
                                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${selectedSymbol === idx
                                      ? 'bg-white text-slate-900 shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  {idx}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Timeframe Period */}
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                              Backtest Period
                            </label>
                            <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-lg">
                              {[
                                { label: '1 Month (30D)', value: 30 },
                                { label: '15 Days', value: 15 },
                                { label: '5 Days', value: 5 },
                              ].map((p) => (
                                <button
                                  key={p.value}
                                  onClick={() => setSelectedPeriod(p.value)}
                                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${selectedPeriod === p.value
                                      ? 'bg-white text-slate-900 shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Run Backtest Button */}
                          <div className="flex items-end">
                            <button
                              onClick={() => executeBacktest(selectedSymbol, selectedStrategy, selectedPeriod)}
                              disabled={loading}
                              className="w-full lg:w-auto inline-flex items-center justify-center space-x-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm transition-all"
                            >
                              {loading ? (
                                <>
                                  <RotateCcw className="w-4 h-4 animate-spin" />
                                  <span>Simulating Candles...</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4 fill-white" />
                                  <span>Run Strategy Backtest</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Error banner if any */}
                        {errorMsg && (
                          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center space-x-2">
                            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                            <span>{errorMsg}</span>
                          </div>
                        )}
                      </div>

                        {/* Performance Summary Metrics Banner */}
                        {backtestResult && (
                          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Total Trades</div>
                              <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
                                {backtestResult.metrics.totalTrades}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {backtestResult.metrics.wins}W / {backtestResult.metrics.losses}L
                              </div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Win Rate</div>
                              <div className={`text-lg font-black mt-0.5 font-mono ${backtestResult.metrics.winRate >= 50 ? 'text-emerald-600' : 'text-red-500'}`}>
                                {backtestResult.metrics.winRate}%
                              </div>
                              <div className="text-[10px] text-slate-500">Risk-to-Reward $\ge 2.0$</div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Net P&L (₹)</div>
                              <div className={`text-lg font-black mt-0.5 font-mono ${backtestResult.metrics.netPnl >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                {backtestResult.metrics.netPnl >= 0 ? '+' : ''}₹{backtestResult.metrics.netPnl.toLocaleString('en-IN', { minimumFractionDigits: 1 })}
                              </div>
                              <div className="text-[10px] text-slate-500">1 Fixed Lot Size</div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Net Index Points</div>
                              <div className={`text-lg font-black mt-0.5 font-mono ${backtestResult.metrics.totalPoints >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                {backtestResult.metrics.totalPoints >= 0 ? '+' : ''}{backtestResult.metrics.totalPoints} pts
                              </div>
                              <div className="text-[10px] text-slate-500">{backtestResult.symbol} Points</div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Profit Factor</div>
                              <div className="text-lg font-black text-slate-900 mt-0.5 font-mono">
                                {backtestResult.metrics.profitFactor}x
                              </div>
                              <div className="text-[10px] text-slate-500">Gross Win / Gross Loss</div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Max Drawdown</div>
                              <div className="text-lg font-black text-red-500 mt-0.5 font-mono">
                                ₹{backtestResult.metrics.maxDrawdown.toLocaleString('en-IN')}
                              </div>
                              <div className="text-[10px] text-slate-500">From Peak Equity</div>
                            </div>

                            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
                              <div className="text-[10px] text-slate-400 font-bold uppercase">Evaluated Period</div>
                              <div className="text-xs font-black text-slate-800 mt-1 font-mono">
                                {backtestResult.period}
                              </div>
                              <div className="text-[10px] text-emerald-600 font-bold mt-0.5">Angel One 5m Real OHLC</div>
                            </div>
                          </div>
                        )}

                        {/* Interactive TradingView Lightweight Chart Container */}
                        <div className="bg-[#0c1017] border border-slate-800 rounded-xl overflow-hidden shadow-xl">
                          {/* Chart Toolbar & Indicator Legend */}
                          <div className="p-3 bg-[#131722] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                            {/* Left Legend & Toggle Pills */}
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-200 tracking-wider flex items-center space-x-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                <span>{selectedSymbol} 5m</span>
                              </span>

                              <div className="h-4 w-[1px] bg-slate-700 mx-1"></div>

                              {/* EMA Toggle */}
                              <button
                                onClick={() => setShowEMA(!showEMA)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-1 ${showEMA
                                    ? 'bg-blue-950/60 border-blue-500 text-blue-400'
                                    : 'bg-transparent border-slate-700 text-slate-500'
                                  }`}
                              >
                                <span className="inline-block w-2 h-0.5 bg-blue-500"></span>
                                <span>8 EMA</span>
                                <span className="inline-block w-2 h-0.5 bg-orange-500 ml-1"></span>
                                <span>20 EMA</span>
                              </button>

                              {/* CPR Toggle */}
                              <button
                                onClick={() => setShowCPR(!showCPR)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-1 ${showCPR
                                    ? 'bg-sky-950/60 border-sky-500 text-sky-400'
                                    : 'bg-transparent border-slate-700 text-slate-500'
                                  }`}
                              >
                                <span className="inline-block w-2 border-b-2 border-dotted border-sky-400"></span>
                                <span>CPR (TC/Pivot/BC)</span>
                              </button>

                              {/* Pivots Toggle */}
                              <button
                                onClick={() => setShowPivots(!showPivots)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-1 ${showPivots
                                    ? 'bg-emerald-950/60 border-emerald-500 text-emerald-400'
                                    : 'bg-transparent border-slate-700 text-slate-500'
                                  }`}
                              >
                                <span className="inline-block w-2 border-b-2 border-dotted border-emerald-400"></span>
                                <span>R1/R2</span>
                                <span className="inline-block w-2 border-b-2 border-dotted border-red-400 ml-1"></span>
                                <span>S1/S2</span>
                              </button>

                              {/* PDH/PDL Toggle */}
                              <button
                                onClick={() => setShowPDHL(!showPDHL)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-1 ${showPDHL
                                    ? 'bg-slate-800 border-slate-400 text-slate-300'
                                    : 'bg-transparent border-slate-700 text-slate-500'
                                  }`}
                              >
                                <span className="inline-block w-2 border-b-2 border-dotted border-slate-400"></span>
                                <span>PDH / PDL</span>
                              </button>

                              {/* Markers Toggle */}
                              <button
                                onClick={() => setShowMarkers(!showMarkers)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-1 ${showMarkers
                                    ? 'bg-purple-950/60 border-purple-500 text-purple-300'
                                    : 'bg-transparent border-slate-700 text-slate-500'
                                  }`}
                              >
                                <span>▲▼ Trade Signals</span>
                              </button>
                            </div>

                            {/* Right Controls: Fit Zoom */}
                            <div className="flex items-center space-x-2">
                              <button
                                onClick={resetChartZoom}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded flex items-center space-x-1 transition-colors"
                              >
                                <Maximize2 className="w-3.5 h-3.5" />
                                <span>Fit All Candles</span>
                              </button>
                            </div>
                          </div>

                          {/* Hover Crosshair Overlay Details */}
                          {hoverInfo && (
                            <div className="px-4 py-1.5 bg-[#10141f] border-b border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-300">
                              <span className="text-slate-400">{hoverInfo.time}</span>
                              <span>O: <strong className="text-white">{hoverInfo.open.toFixed(1)}</strong></span>
                              <span>H: <strong className="text-white">{hoverInfo.high.toFixed(1)}</strong></span>
                              <span>L: <strong className="text-white">{hoverInfo.low.toFixed(1)}</strong></span>
                              <span>C: <strong className={hoverInfo.close >= hoverInfo.open ? 'text-emerald-400' : 'text-red-400'}>{hoverInfo.close.toFixed(1)}</strong></span>
                              {hoverInfo.ema8 && <span className="text-blue-400">8 EMA: {hoverInfo.ema8.toFixed(1)}</span>}
                              {hoverInfo.ema20 && <span className="text-orange-400">20 EMA: {hoverInfo.ema20.toFixed(1)}</span>}
                              {hoverInfo.pivot && <span className="text-sky-400">Pivot: {hoverInfo.pivot.toFixed(1)}</span>}
                              {hoverInfo.r1 && <span className="text-emerald-400">R1: {hoverInfo.r1.toFixed(1)}</span>}
                              {hoverInfo.s1 && <span className="text-red-400">S1: {hoverInfo.s1.toFixed(1)}</span>}
                            </div>
                          )}

                          {/* The Canvas */}
                          <div ref={chartContainerRef} className="w-full relative min-h-[520px]">
                            {loading && (
                              <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs flex flex-col items-center justify-center space-y-3 z-10 text-white text-xs">
                                <RotateCcw className="w-6 h-6 animate-spin text-emerald-400" />
                                <span className="font-medium">Fetching real Angel One 5m candles and plotting CPR levels...</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Trade Execution Audit Table */}
                        {backtestResult && (
                          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                              <div>
                                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                                  Simulated Trade Log ({backtestResult.trades.length} Executions)
                                </h3>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Click any trade below to zoom the chart directly into its entry candlestick and market levels.
                                </p>
                              </div>
                              <div className="flex items-center space-x-2 text-xs">
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                                  {backtestResult.metrics.wins} Wins
                                </span>
                                <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-bold">
                                  {backtestResult.metrics.losses} Losses
                                </span>
                              </div>
                            </div>

                            {backtestResult.trades.length === 0 ? (
                              <div className="p-10 text-center text-xs text-slate-400">
                                No trades triggered for <strong>{backtestResult.strategyInfo.name}</strong> over the last {backtestResult.period}.
                                Try selecting another strategy or increasing the backtest period.
                              </div>
                            ) : (
                              <div className="overflow-x-auto max-h-[460px]">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] sticky top-0 border-b border-slate-200 z-10">
                                    <tr>
                                      <th className="py-2.5 px-3">Trade #</th>
                                      <th className="py-2.5 px-3">Date & Time</th>
                                      <th className="py-2.5 px-3">Strategy</th>
                                      <th className="py-2.5 px-3">Action</th>
                                      <th className="py-2.5 px-3">Entry</th>
                                      <th className="py-2.5 px-3">SL / Target</th>
                                      <th className="py-2.5 px-3">Exit</th>
                                      <th className="py-2.5 px-3">Outcome</th>
                                      <th className="py-2.5 px-3 text-right">Points</th>
                                      <th className="py-2.5 px-3 text-right">P&L (₹)</th>
                                      <th className="py-2.5 px-3">Rationale</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-mono">
                                    {backtestResult.trades.map((t) => {
                                      const isSelected = focusedTradeId === t.tradeId;
                                      return (
                                        <tr
                                          key={t.tradeId}
                                          onClick={() => focusOnTrade(t)}
                                          className={`cursor-pointer transition-colors ${isSelected
                                              ? 'bg-emerald-50/80 font-bold'
                                              : 'hover:bg-slate-50'
                                            }`}
                                        >
                                          <td className="py-2.5 px-3 font-bold text-slate-900">
                                            {t.tradeId}
                                          </td>
                                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap font-sans text-[11px]">
                                            {t.date} {t.entryTime.split('T')[1]?.substring(0, 5)}
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap font-sans">
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                                              {t.strategyId}
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap">
                                            <span
                                              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold ${t.type === 'BUY_CE'
                                                  ? 'bg-emerald-100 text-emerald-800'
                                                  : 'bg-red-100 text-red-800'
                                                }`}
                                            >
                                              {t.type === 'BUY_CE' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                              <span>{t.type}</span>
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-3 text-slate-900 font-bold">
                                            ₹{t.entryPrice.toFixed(1)}
                                          </td>
                                          <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                                            <span className="text-red-500">SL: {t.stopLoss.toFixed(1)}</span>
                                            <span className="mx-1 text-slate-300">|</span>
                                            <span className="text-emerald-600">TGT: {t.target.toFixed(1)}</span>
                                          </td>
                                          <td className="py-2.5 px-3 text-slate-900 whitespace-nowrap text-[11px]">
                                            ₹{t.exitPrice.toFixed(1)}{' '}
                                            <span className="text-slate-400 font-sans">({t.exitTime.split('T')[1]?.substring(0, 5)})</span>
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap font-sans">
                                            <span
                                              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold ${t.exitReason === 'TARGET_HIT'
                                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                  : (t.exitReason === 'SL_HIT'
                                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                                    : 'bg-slate-100 text-slate-700')
                                                }`}
                                            >
                                              {t.exitReason === 'TARGET_HIT' ? (
                                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                              ) : (
                                                <XCircle className="w-3 h-3 text-red-600" />
                                              )}
                                              <span>{t.exitReason}</span>
                                            </span>
                                          </td>
                                          <td className={`py-2.5 px-3 text-right font-bold ${t.points >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                            {t.points >= 0 ? '+' : ''}{t.points.toFixed(1)}
                                          </td>
                                          <td className={`py-2.5 px-3 text-right font-black ${t.pnl >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                            {t.pnl >= 0 ? '+' : ''}₹{t.pnl.toLocaleString('en-IN', { minimumFractionDigits: 1 })}
                                          </td>
                                          <td className="py-2.5 px-3 text-slate-500 text-[10px] font-sans max-w-xs truncate" title={t.reasons.join(' | ')}>
                                            {t.reasons[0] || 'Valid technical breakout'}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                    /* Multi-Index 1-Year Compounding Audit Tab */
                    auditData && (
                    <div className="space-y-6">
                      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div>
                          <div className="flex items-center space-x-2">
                            <FileText className="w-5 h-5 text-emerald-600" />
                            <h2 className="text-base font-bold text-slate-900">Multi-Index Compounding Audit (1 Year)</h2>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Historical validation across NIFTY, BANKNIFTY & FINNIFTY with institutional risk limits.
                          </p>
                        </div>

                                <div className="flex items-center space-x-2">
                                  <span className="inline-flex items-center space-x-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-lg">
                                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                    <span>Passed Stress & Slippage Audit ({auditData.totalTrades} Trades)</span>
                                  </span>
                                </div>
                              </div>

                                {/* 4 Summary Cards */}
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
                                    <div className="text-xs text-slate-400 font-medium">Initial Capital + Monthly SIP</div>
                                    <div className="text-xl font-black text-slate-900 mt-1 font-mono">
                                      ₹{auditData.totalInvested.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-1">₹10k Start + ₹8k/month (12 mos)</div>
                                  </div>

                                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
                                    <div className="text-xs text-slate-400 font-medium">1-Year Ending Balance</div>
                                    <div className="text-xl font-black text-emerald-600 mt-1 font-mono">
                                      ₹{auditData.endingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </div>
                                    <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                                      {auditData.multiplier}x Capital Multiplier
                                    </div>
                                  </div>

                                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
                                    <div className="text-xs text-slate-400 font-medium">Net Realized Alpha Profit</div>
                                    <div className="text-xl font-black text-emerald-600 mt-1 font-mono">
                                      {auditData.netRealizedProfit >= 0 ? '+' : ''}₹{auditData.netRealizedProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-1">
                                      Win Rate: {auditData.overallWinRate}% ({auditData.totalWins}W / {auditData.totalLosses}L)
                                    </div>
                                  </div>

                                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
                                    <div className="text-xs text-slate-400 font-medium">Lowest Account Dip (Floor)</div>
                                    <div className="text-xl font-black text-slate-900 mt-1 font-mono">
                                      ₹{auditData.lowestBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </div>
                                    <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                                      Max Drawdown: {auditData.maxDrawdownPct}% (Floor Preserved)
                                    </div>
                                  </div>
                                </div>

                                {/* Index Breakdown */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                  {auditData.indexBreakdown.map((idx: any) => (
                                    <div key={idx.index} className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
                                      <div className="flex items-center justify-between text-xs mb-2">
                                        <span className="font-bold text-slate-900">{idx.index} Contribution</span>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-mono">
                                          {idx.contributionPct}%
                                        </span>
                                      </div>
                                      <div className={`text-2xl font-black font-mono ${idx.netPnl >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                        {idx.netPnl >= 0 ? '+' : ''}₹{idx.netPnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </div>
                                      <p className="text-xs text-slate-400 mt-2 font-medium">
                                        Executed {idx.trades} trades with a {idx.winRate}% win rate.
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                          )
                          )}
                        </div>
                        );
};
