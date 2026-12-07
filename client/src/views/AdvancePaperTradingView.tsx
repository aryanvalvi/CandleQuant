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
  Layers,
  AlertCircle,
  FileText,
  CheckCircle2,
  Calendar,
  Sparkles,
  Calculator,
  BarChart3,
  Maximize2,
  Zap,
  ArrowRight,
  Wallet,
  Power
} from 'lucide-react';

interface StrategyOption {
  id: string;
  name: string;
  category: string;
  description: string;
}

const ALL_14_STRATEGIES: StrategyOption[] = [
  { id: 'CPR_BO', name: 'CPR Breakout (CPR BO)', category: 'Breakout', description: 'Directional breakout through Central Pivot Range. Strictly max 1 trade/day.' },
  { id: 'RCBO', name: 'Red Candle Breakout (RCBO)', category: 'Breakout', description: '1st Candle is Bearish Red. Trapped bears break UP above Candle 1 High -> BUY_CE.' },
  { id: 'GCBO', name: 'Green Candle Breakout (GCBO)', category: 'Breakdown', description: '1st Candle is Bullish Green. Trapped bulls break DOWN below Candle 1 Low -> BUY_PE.' },
  { id: 'GCR', name: 'Green Candle Retracement (GCR)', category: 'Retracement', description: 'Price retraces down into Support/CPR/20 EMA and confirms Bullish rejection -> BUY_CE.' },
  { id: 'RCR', name: 'Red Candle Retracement (RCR)', category: 'Retracement', description: 'Price retraces up into Resistance/CPR/20 EMA and confirms Bearish rejection -> BUY_PE.' },
  { id: 'OD', name: 'Open Drive Breakout (OD)', category: 'Opening Window', description: '9:15 AM first candle has zero/minimal wick and drives violently in one direction.' },
  { id: 'ODR', name: 'Open Drive Rejection (ODR)', category: 'Opening Window', description: 'Opening candle tests key pivot/CPR and gets violently rejected back into range.' },
  { id: 'PPT', name: 'Pivot Pressure Trade (PPT)', category: 'Opening Window', description: 'Opening candle traps traders against CPR cushion with strong pinbar rejection.' },
  { id: 'GAP_REJECTION', name: 'Gap Rejection (Gap Fill)', category: 'Mean Reversion', description: 'Gap up/down gets rejected at prior day high/low and fills the opening gap.' },
  { id: 'GAP_FILL_BO', name: 'Gap Fill Breakout', category: 'Breakout', description: 'Gap fill completed and price breaks out aggressively beyond gap boundary.' },
  { id: 'STAR', name: 'Morning / Evening Star', category: 'Reversal', description: '3-candle institutional reversal pattern at key pivot/CPR support or resistance.' },
  { id: 'VCPR', name: 'Virgin CPR Reversal', category: 'Institutional', description: 'Reaction and rejection from untested Virgin CPR from previous sessions.' },
  { id: 'M_REVERSAL', name: 'M Reversal (Double Top)', category: 'Reversal', description: 'Double top rejection at resistance/R1/R2 confirming neckline breakdown.' },
  { id: 'W_REVERSAL', name: 'W Reversal (Double Bottom)', category: 'Reversal', description: 'Double bottom bounce at support/S1/S2 confirming neckline breakout.' }
];

const TOP_5_STRATEGIES = ['CPR_BO', 'OD', 'RCBO', 'W_REVERSAL', 'GAP_REJECTION'];

function formatYMD(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const AdvancePaperTradingView: React.FC = () => {
  // Navigation tabs within view
  const [activeTab, setActiveTab] = useState<'chart' | 'leaderboard' | 'compounding' | 'ledger'>('chart');

  // Configuration State
  const [selectedSymbol, setSelectedSymbol] = useState<string>('NIFTY');
  const [selectedStrategies, setSelectedStrategies] = useState<string[]>(['CPR_BO', 'OD', 'RCBO', 'W_REVERSAL']);
  
  // Date Range (Calendar)
  const defaultTo = formatYMD(new Date());
  const defaultFrom = (() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    return formatYMD(d);
  })();

  const [fromDate, setFromDate] = useState<string>(defaultFrom);
  const [toDate, setToDate] = useState<string>(defaultTo);

  // Capital & Compounding settings
  const [initialCapital, setInitialCapital] = useState<number>(10000);
  const [monthlyDeposit, setMonthlyDeposit] = useState<number>(0);
  const [compoundingEnabled, setCompoundingEnabled] = useState<boolean>(true);

  // Execution State
  const [loading, setLoading] = useState<boolean>(false);
  const [backtestResult, setBacktestResult] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Chart Visibility Toggles
  const [showEMA, setShowEMA] = useState<boolean>(true);
  const [showCPR, setShowCPR] = useState<boolean>(true);
  const [showPivots, setShowPivots] = useState<boolean>(true);
  const [showPDHL, setShowPDHL] = useState<boolean>(true);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);

  // Focused trade
  const [focusedTradeId, setFocusedTradeId] = useState<string | null>(null);

  // Chart Container Ref & Chart Instances
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<any>(null);

  // Series references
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
  } | null>(null);

  const [applyingToDaemon, setApplyingToDaemon] = useState<boolean>(false);
  const [daemonSyncSuccess, setDaemonSyncSuccess] = useState<string | null>(null);

  // Load configured strategies from StrategyConfig on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await api.getStrategyConfig();
        if (res.success && res.config && res.config.strategies) {
          const enabled = Object.entries(res.config.strategies)
            .filter(([_, val]) => val !== false)
            .map(([key]) => {
              if (key === 'VIRGIN_CPR') return 'VCPR';
              if (key === 'GAP_FILL') return 'GAP_FILL_BO';
              return key;
            });
          if (enabled.length > 0) {
            const unique = Array.from(new Set(enabled)).filter(id => ALL_14_STRATEGIES.some(s => s.id === id));
            if (unique.length > 0) setSelectedStrategies(unique);
          }
        }
      } catch (e) {
        console.error('Failed to load StrategyConfig:', e);
      }
    })();
  }, []);

  const applyToLiveDaemon = async () => {
    setApplyingToDaemon(true);
    try {
      const stratMap: Record<string, boolean> = {};
      ALL_14_STRATEGIES.forEach(s => {
        stratMap[s.id] = selectedStrategies.includes(s.id);
      });
      // also set aliases
      stratMap['VIRGIN_CPR'] = stratMap['VCPR'];
      stratMap['GAP_FILL'] = stratMap['GAP_FILL_BO'];

      await api.updateStrategyConfig({
        strategies: stratMap
      });
      setDaemonSyncSuccess(`Live Daemon updated! It will strictly execute ONLY your ${selectedStrategies.length} selected strategies.`);
      setTimeout(() => setDaemonSyncSuccess(null), 5000);
    } catch (err: any) {
      alert('Failed to update live daemon: ' + err.message);
    } finally {
      setApplyingToDaemon(false);
    }
  };

  // Strategy Toggle Helper
  const toggleStrategy = (id: string) => {
    if (selectedStrategies.includes(id)) {
      if (selectedStrategies.length === 1) return; // Keep at least one
      setSelectedStrategies(selectedStrategies.filter(s => s !== id));
    } else {
      setSelectedStrategies([...selectedStrategies, id]);
    }
  };

  const selectAll = () => {
    setSelectedStrategies(ALL_14_STRATEGIES.map(s => s.id));
  };

  const selectTop5 = () => {
    setSelectedStrategies(TOP_5_STRATEGIES);
  };

  // Date Preset Handlers
  const setPreset = (months: number) => {
    const to = new Date();
    const from = new Date();
    from.setMonth(from.getMonth() - months);
    setToDate(formatYMD(to));
    setFromDate(formatYMD(from));
  };

  // Run Simulation Handler
  const executeSimulation = async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await api.runVisualBacktest({
        symbol: selectedSymbol,
        selectedStrategies,
        fromDate,
        toDate,
        initialCapital,
        monthlyDeposit,
        compoundingEnabled
      });

      if (res && res.success) {
        setBacktestResult(res);
      } else {
        setErrorMsg('No backtest results returned.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error executing backtest simulation');
    } finally {
      setLoading(false);
    }
  };

  // Run once on initial load
  useEffect(() => {
    executeSimulation();
  }, []);

  // Render TradingView Chart
  useEffect(() => {
    if (!chartContainerRef.current || !backtestResult || !backtestResult.chartData || activeTab !== 'chart') {
      return;
    }

    const container = chartContainerRef.current;
    container.innerHTML = '';

    const chart = createChart(container, {
      width: container.clientWidth || 900,
      height: 520,
      layout: {
        background: { type: ColorType.Solid, color: '#0c1017' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
        horzLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
      },
      crosshair: {
        mode: 1,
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
        scaleMargins: { top: 0.1, bottom: 0.15 },
      },
      timeScale: {
        borderColor: '#1e293b',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartInstanceRef.current = chart;

    // Candlestick Series
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });
    candleSeriesRef.current = candleSeries;

    const formattedCandles = backtestResult.chartData.candles
      .map((c: any) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
      .sort((a: any, b: any) => (a.time as number) - (b.time as number));

    candleSeries.setData(formattedCandles);

    // 8 EMA
    const ema8Series = chart.addSeries(LineSeries, {
      color: '#3b82f6',
      lineWidth: 2,
      priceLineVisible: false,
      title: '8 EMA',
    });
    ema8SeriesRef.current = ema8Series;
    if (showEMA && backtestResult.chartData.ema8) {
      ema8Series.setData(backtestResult.chartData.ema8.map((d: any) => ({ time: d.time as Time, value: d.value })));
    }

    // 20 EMA
    const ema20Series = chart.addSeries(LineSeries, {
      color: '#f97316',
      lineWidth: 2,
      priceLineVisible: false,
      title: '20 EMA',
    });
    ema20SeriesRef.current = ema20Series;
    if (showEMA && backtestResult.chartData.ema20) {
      ema20Series.setData(backtestResult.chartData.ema20.map((d: any) => ({ time: d.time as Time, value: d.value })));
    }

    // CPR Levels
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
      if (levels.pivot) cprPivotSeries.setData(levels.pivot.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.tc) cprTcSeries.setData(levels.tc.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.bc) cprBcSeries.setData(levels.bc.map((d: any) => ({ time: d.time as Time, value: d.value })));
    }

    // Floor Pivots
    const r1Series = chart.addSeries(LineSeries, { color: '#22c55e', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'R1' });
    const r2Series = chart.addSeries(LineSeries, { color: '#16a34a', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'R2' });
    const s1Series = chart.addSeries(LineSeries, { color: '#ef4444', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'S1' });
    const s2Series = chart.addSeries(LineSeries, { color: '#dc2626', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'S2' });
    r1SeriesRef.current = r1Series;
    r2SeriesRef.current = r2Series;
    s1SeriesRef.current = s1Series;
    s2SeriesRef.current = s2Series;

    if (showPivots && levels) {
      if (levels.r1) r1Series.setData(levels.r1.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.r2) r2Series.setData(levels.r2.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.s1) s1Series.setData(levels.s1.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.s2) s2Series.setData(levels.s2.map((d: any) => ({ time: d.time as Time, value: d.value })));
    }

    // PDH & PDL
    const pdhSeries = chart.addSeries(LineSeries, { color: '#eab308', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDH' });
    const pdlSeries = chart.addSeries(LineSeries, { color: '#a855f7', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDL' });
    pdhSeriesRef.current = pdhSeries;
    pdlSeriesRef.current = pdlSeries;

    if (showPDHL && levels) {
      if (levels.pdh) pdhSeries.setData(levels.pdh.map((d: any) => ({ time: d.time as Time, value: d.value })));
      if (levels.pdl) pdlSeries.setData(levels.pdl.map((d: any) => ({ time: d.time as Time, value: d.value })));
    }

    // Chart Markers
    if (showMarkers && backtestResult.chartData.markers && backtestResult.chartData.markers.length > 0) {
      try {
        const markers = backtestResult.chartData.markers.map((m: any) => ({
          time: m.time as Time,
          position: m.position,
          color: m.color,
          shape: m.shape,
          text: m.text,
        }));
        markersPluginRef.current = createSeriesMarkers(candleSeries, markers);
      } catch (e) {}
    }

    // Crosshair move handler
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoverInfo(null);
        return;
      }
      const candleData = param.seriesData.get(candleSeries) as any;
      if (candleData) {
        const dateObj = new Date((param.time as number) * 1000);
        setHoverInfo({
          time: dateObj.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          open: candleData.open,
          high: candleData.high,
          low: candleData.low,
          close: candleData.close,
        });
      }
    });

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [backtestResult, activeTab, showEMA, showCPR, showPivots, showPDHL, showMarkers]);

  // Center chart on selected trade
  const focusTradeOnChart = (trade: any) => {
    setActiveTab('chart');
    setFocusedTradeId(trade.tradeId);
    setTimeout(() => {
      if (chartInstanceRef.current && trade.entryUnix) {
        chartInstanceRef.current.timeScale().setVisibleRange({
          from: (trade.entryUnix - 3600 * 4) as Time,
          to: (trade.exitUnix ? trade.exitUnix + 3600 * 4 : trade.entryUnix + 3600 * 8) as Time,
        });
      }
    }, 150);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-emerald-400 font-semibold text-xs tracking-wider uppercase mb-1">
              <Sparkles className="w-4 h-4" />
              <span>Advance Paper Trading & Quant Studio</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Custom Multi-Strategy Backtest Desk
            </h1>
            <p className="text-slate-400 text-xs mt-1 max-w-2xl">
              Tick-accurate simulation on 5-minute candles from Angel One SmartAPI with persistent DB caching, strategy leaderboard ranking, and month-by-month compounding wealth projection.
            </p>
          </div>
          <div className="flex items-center space-x-3">
            <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Local DB Cache: Active</span>
            </div>
            <button
              onClick={executeSimulation}
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center space-x-2 transition-all shadow-md cursor-pointer"
            >
              {loading ? (
                <>
                  <RotateCcw className="w-4 h-4 animate-spin" />
                  <span>Simulating...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Run Simulation</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Advanced Controls Desk */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Index Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Select Index
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'NIFTY', name: 'NIFTY 50', lot: '25 qty' },
                { id: 'BANKNIFTY', name: 'BANKNIFTY', lot: '15 qty' },
                { id: 'FINNIFTY', name: 'FINNIFTY', lot: '25 qty' },
              ].map((idx) => {
                const isSelected = selectedSymbol === idx.id;
                return (
                  <button
                    key={idx.id}
                    onClick={() => setSelectedSymbol(idx.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/60 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`text-xs font-bold ${isSelected ? 'text-indigo-900' : 'text-slate-800'}`}>
                      {idx.name}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">Lot: {idx.lot}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Calendar Date Range */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span>Calendar Date Range</span>
              </label>
              <div className="flex items-center space-x-1">
                <button
                  onClick={() => setPreset(1)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded cursor-pointer"
                >
                  1M
                </button>
                <button
                  onClick={() => setPreset(3)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded cursor-pointer"
                >
                  3M
                </button>
                <button
                  onClick={() => setPreset(6)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded cursor-pointer"
                >
                  6M
                </button>
                <button
                  onClick={() => setPreset(12)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-100 hover:bg-indigo-200 text-indigo-700 rounded cursor-pointer font-bold"
                >
                  1 Year (Max)
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] text-slate-400 block mb-1">From Date</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block mb-1">To Date</span>
                <input
                  type="date"
                  value={toDate}
                  max={defaultTo}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Capital & Compounding Configuration */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
              <Calculator className="w-3.5 h-3.5 text-emerald-600" />
              <span>Capital & Sizing</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] text-slate-400 block mb-1">Starting Capital (₹)</span>
                <input
                  type="number"
                  step="5000"
                  value={initialCapital}
                  onChange={(e) => setInitialCapital(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block mb-1">Monthly Deposit (₹)</span>
                <input
                  type="number"
                  step="1000"
                  value={monthlyDeposit}
                  onChange={(e) => setMonthlyDeposit(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
              <span className="text-xs text-slate-600 font-medium">Auto Compounding Sizing</span>
              <button
                type="button"
                onClick={() => setCompoundingEnabled(!compoundingEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                  compoundingEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    compoundingEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Strategy Multi-Selection Grid */}
        <div className="pt-4 border-t border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-2">
                <span>Select Strategies to Simulate</span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                  {selectedStrategies.length} of 14 Selected
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Click any strategy to include or exclude from the backtest portfolio.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={selectAll}
                className="px-3 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                Select All 14
              </button>
              <button
                onClick={selectTop5}
                className="px-3 py-1 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
              >
                Top 5 Performers
              </button>
              <button
                onClick={applyToLiveDaemon}
                disabled={applyingToDaemon}
                title="Save selected strategies to the live execution engine"
                className="px-3.5 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer flex items-center space-x-1.5 shadow-xs disabled:opacity-50"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{applyingToDaemon ? 'Syncing...' : `Arm Live Daemon (${selectedStrategies.length} Selected)`}</span>
              </button>
            </div>
          </div>

          {daemonSyncSuccess && (
            <div className="mb-3 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center space-x-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">{daemonSyncSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
            {ALL_14_STRATEGIES.map((strat) => {
              const isSelected = selectedStrategies.includes(strat.id);
              return (
                <div
                  key={strat.id}
                  onClick={() => toggleStrategy(strat.id)}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer select-none flex flex-col justify-between ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/50 shadow-xs'
                      : 'border-slate-200 bg-slate-50/60 opacity-60 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-slate-500">
                      {strat.category}
                    </span>
                    {isSelected ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-slate-300 block"></span>
                    )}
                  </div>
                  <div>
                    <div className={`text-xs font-bold leading-tight ${isSelected ? 'text-slate-900' : 'text-slate-600'}`}>
                      {strat.id}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {strat.name.split('(')[0]}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 3. Results Section */}
      {backtestResult && (() => {
        const compReport = backtestResult.compoundingReport;
        const totalInvested = compReport ? compReport.totalDeposits : initialCapital;
        const finalEndingBalance = compReport ? compReport.finalCompoundedBalance : initialCapital;
        const compoundedNetProfit = compReport?.compoundedNetProfit !== undefined 
          ? compReport.compoundedNetProfit 
          : (finalEndingBalance - totalInvested);
        const compoundedRoi = totalInvested > 0 
          ? ((compoundedNetProfit / totalInvested) * 100).toFixed(1)
          : '0.0';
        const lotMultiplier = selectedSymbol === 'BANKNIFTY' ? 15 : (selectedSymbol === 'FINNIFTY' ? 25 : 25);
        const nextLots = compReport?.nextCompoundedLots || Math.max(1, Math.floor(finalEndingBalance / 15000));
        const nextQty = nextLots * lotMultiplier;

        return (
          <div className="space-y-6">
            {/* Top KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {/* Card 1: Total Invested */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-1">
                  <Wallet className="w-3 h-3 text-indigo-500" />
                  <span>Total Invested</span>
                </span>
                <div className="text-lg font-bold text-slate-900 mt-1">
                  ₹{totalInvested.toLocaleString('en-IN')}
                </div>
                <span className="text-[10px] font-medium text-slate-500">
                  Base ₹{initialCapital.toLocaleString('en-IN')} {monthlyDeposit > 0 ? `+ ₹${monthlyDeposit}/mo` : 'capital'}
                </span>
              </div>

              {/* Card 2: Compounded Net Profit */}
              <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-xs bg-emerald-50/20">
                <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider flex items-center space-x-1">
                  <TrendingUp className="w-3 h-3 text-emerald-600" />
                  <span>Compounded Profit</span>
                </span>
                <div className={`text-lg font-bold mt-1 ${compoundedNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {compoundedNetProfit >= 0 ? '+' : ''}₹{compoundedNetProfit.toLocaleString('en-IN')}
                </div>
                <span className="text-[10px] font-bold text-emerald-600">
                  +{compoundedRoi}% Total Net Return
                </span>
              </div>

              {/* Card 3: Ending Account Balance */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Final Ending Balance
                </span>
                <div className="text-lg font-bold text-slate-900 mt-1">
                  ₹{finalEndingBalance.toLocaleString('en-IN')}
                </div>
                <span className="text-[10px] font-semibold text-emerald-600">
                  {compReport?.compoundedMultiplier || '1.0'}x Capital Growth
                </span>
              </div>

              {/* Card 4: Next Position Size */}
              <div className="bg-white border border-indigo-200 rounded-xl p-4 shadow-xs bg-indigo-50/20">
                <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider flex items-center space-x-1">
                  <Zap className="w-3 h-3 text-indigo-600" />
                  <span>Next Lot Size</span>
                </span>
                <div className="text-lg font-bold text-indigo-900 mt-1">
                  {nextLots} Lot{nextLots > 1 ? 's' : ''} ({nextQty} Qty)
                </div>
                <span className="text-[10px] font-medium text-indigo-600">
                  Auto-sized for next trade
                </span>
              </div>

              {/* Card 5: Win Rate */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Win Rate & Trades
                </span>
                <div className="text-lg font-bold text-slate-900 mt-1">
                  {backtestResult.metrics.winRate}%
                </div>
                <span className="text-[10px] font-medium text-slate-500">
                  {backtestResult.metrics.wins}W / {backtestResult.metrics.losses}L ({backtestResult.metrics.totalTrades} trades)
                </span>
              </div>

              {/* Card 6: Profit Factor & Drawdown */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  PF & Max Drawdown
                </span>
                <div className="text-lg font-bold text-slate-900 mt-1">
                  PF {backtestResult.metrics.profitFactor}
                </div>
                <span className="text-[10px] font-medium text-rose-600">
                  Max DD: -₹{backtestResult.metrics.maxDrawdown.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Executive Compounding Summary Banner (Always Visible across all tabs) */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-900/60 rounded-2xl p-5 shadow-lg text-white">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center space-x-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                    <Zap className="w-4 h-4 text-emerald-400" />
                    <span>Compounding Wealth Growth Summary</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold">
                    <span className="text-slate-300">Invested: <b className="text-white">₹{totalInvested.toLocaleString('en-IN')}</b></span>
                    <ArrowRight className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-300">Total Profit: <b className="text-emerald-400">+{compoundedNetProfit >= 0 ? '+' : ''}₹{compoundedNetProfit.toLocaleString('en-IN')} ({compoundedRoi}%)</b></span>
                    <ArrowRight className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-300">Ending Balance: <b className="text-emerald-300">₹{finalEndingBalance.toLocaleString('en-IN')}</b></span>
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span>Next trade sizing: <b className="text-indigo-300 font-bold">{nextLots} Lots ({nextQty} Qty)</b></span>
                    <span>•</span>
                    <span>Compounding added <b className="text-emerald-400 font-bold">+₹{(compReport?.compoundingAlpha || 0).toLocaleString('en-IN')} extra</b> vs fixed 1-lot (+₹{backtestResult.metrics.netPnl.toLocaleString('en-IN')})</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 shrink-0">
                  <button
                    onClick={() => setActiveTab('compounding')}
                    className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center space-x-2 transition-all cursor-pointer shadow-md ${
                      activeTab === 'compounding'
                        ? 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-300'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    }`}
                  >
                    <span>View Monthly Lots Roadmap</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Results Navigation Bar */}
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                {[
                  { id: 'compounding', label: 'Compounding & Lots Roadmap', icon: TrendingUp, badge: `+₹${compoundedNetProfit.toLocaleString('en-IN')}` },
                  { id: 'leaderboard', label: 'Strategy Leaderboard', icon: Layers },
                  { id: 'chart', label: 'TradingView Chart', icon: BarChart3 },
                  { id: 'ledger', label: `Trades Audit (${backtestResult.trades.length})`, icon: FileText },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

          {/* TAB 1: TradingView Chart */}
          {activeTab === 'chart' && (
            <div className="bg-[#0c1017] border border-slate-800 rounded-2xl p-5 shadow-2xl relative">
              {/* Chart Top Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80 mb-3">
                <div className="flex items-center space-x-3">
                  <span className="text-xs font-bold text-white tracking-wide">
                    {selectedSymbol} 5m Candles
                  </span>
                  {hoverInfo ? (
                    <div className="flex items-center space-x-3 text-[11px] text-slate-400 font-mono">
                      <span>{hoverInfo.time}</span>
                      <span>O: <b className="text-slate-200">{hoverInfo.open}</b></span>
                      <span>H: <b className="text-emerald-400">{hoverInfo.high}</b></span>
                      <span>L: <b className="text-rose-400">{hoverInfo.low}</b></span>
                      <span>C: <b className="text-slate-200">{hoverInfo.close}</b></span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">Hover crosshair over bars for OHLC</span>
                  )}
                </div>

                {/* Overlays Toggles */}
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setShowEMA(!showEMA)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      showEMA ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    EMA 8/20
                  </button>
                  <button
                    onClick={() => setShowCPR(!showCPR)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      showCPR ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    CPR
                  </button>
                  <button
                    onClick={() => setShowPivots(!showPivots)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      showPivots ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    R1/S1
                  </button>
                  <button
                    onClick={() => setShowPDHL(!showPDHL)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      showPDHL ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    PDH/PDL
                  </button>
                  <button
                    onClick={() => setShowMarkers(!showMarkers)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                      showMarkers ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    Signals
                  </button>
                </div>
              </div>

              {/* Chart Canvas */}
              <div ref={chartContainerRef} className="w-full h-[520px] rounded-xl overflow-hidden" />
            </div>
          )}

          {/* TAB 2: Strategy Leaderboard */}
          {activeTab === 'leaderboard' && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Strategy Performance Leaderboard
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Which strategies executed well vs which underperformed across the tested period.
                  </p>
                </div>
              </div>

              {/* Compounding Reminder Banner inside Leaderboard */}
              <div className="p-4 bg-gradient-to-r from-indigo-50 to-emerald-50 border-b border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center space-x-2 text-indigo-900 text-xs">
                  <Zap className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    Invested: <b>₹{totalInvested.toLocaleString('en-IN')}</b> ➔ Total Compounded Profit: <b className="text-emerald-700">+{compoundedNetProfit >= 0 ? '+' : ''}₹{compoundedNetProfit.toLocaleString('en-IN')} (+{compoundedRoi}%)</b> ➔ Final Balance: <b className="text-indigo-950">₹{finalEndingBalance.toLocaleString('en-IN')}</b>. Next Position Size: <b className="text-indigo-700 font-bold">{nextLots} Lots ({nextQty} Qty)</b>.
                  </span>
                </div>
                <button
                  onClick={() => setActiveTab('compounding')}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs shrink-0 flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <span>See Monthly Lots Breakdown</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Strategy</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3 text-right">Trades</th>
                      <th className="py-3 px-3 text-right">Win Rate</th>
                      <th className="py-3 px-3 text-right">Total Pts</th>
                      <th className="py-3 px-3 text-right">Gross Profit</th>
                      <th className="py-3 px-3 text-right">Gross Loss</th>
                      <th className="py-3 px-3 text-right">Net P&L</th>
                      <th className="py-3 px-3 text-right">Profit Factor</th>
                      <th className="py-3 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {backtestResult.strategyLeaderboard?.map((s: any) => {
                      const isPositive = s.netPnl > 0;
                      return (
                        <tr key={s.strategyId} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{s.strategyName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{s.strategyId}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-600 font-semibold">
                              {s.category}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-800">
                            {s.tradesCount}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span className={`font-bold ${s.winRate >= 50 ? 'text-emerald-600' : 'text-slate-700'}`}>
                              {s.winRate}%
                            </span>
                            <div className="text-[10px] text-slate-400">{s.wins}W / {s.losses}L</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-slate-800">
                            {s.totalPoints >= 0 ? '+' : ''}{s.totalPoints}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-emerald-600">
                            ₹{s.grossProfit.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-rose-600">
                            -₹{s.grossLoss.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            <span className={isPositive ? 'text-emerald-600' : 'text-rose-600'}>
                              {isPositive ? '+' : ''}₹{s.netPnl.toLocaleString('en-IN')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-indigo-600 font-mono">
                            {s.profitFactor}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                              s.status === 'ELITE'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : s.status === 'PROFITABLE'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}>
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Compounding & Lots Roadmap */}
          {activeTab === 'compounding' && backtestResult.compoundingReport && (
            <div className="space-y-6">
              {/* Compounding Comparison Banner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
                    <Wallet className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Total Capital Invested</span>
                  </span>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    ₹{totalInvested.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Base ₹{initialCapital.toLocaleString('en-IN')} {monthlyDeposit > 0 ? `+ ₹${monthlyDeposit}/mo` : 'One-Time Initial'}
                  </span>
                </div>

                <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs bg-emerald-50/20">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider flex items-center space-x-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Total Compounded Profit</span>
                  </span>
                  <div className="text-2xl font-bold text-emerald-600 mt-1">
                    +{compoundedNetProfit >= 0 ? '+' : ''}₹{compoundedNetProfit.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[11px] font-bold text-emerald-600">
                    +{compoundedRoi}% Pure Compounded Gain
                  </span>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Ending Account Balance
                  </span>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    ₹{finalEndingBalance.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-600">
                    {backtestResult.compoundingReport.compoundedMultiplier}x Initial Capital Multiplier
                  </span>
                </div>

                <div className="bg-gradient-to-br from-indigo-50 to-emerald-50 border border-indigo-200 rounded-xl p-5 shadow-xs">
                  <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider flex items-center space-x-1.5">
                    <Zap className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Next Compounded Position</span>
                  </span>
                  <div className="text-2xl font-bold text-indigo-900 mt-1">
                    {nextLots} Lots ({nextQty} Qty)
                  </div>
                  <span className="text-[11px] text-indigo-600 font-medium">
                    Auto-sized for next trade / month
                  </span>
                </div>
              </div>

              {/* Side-by-side Fixed vs Compounding Callout */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-slate-800">Fixed 1-Lot Trading:</span> Fixed 1-lot captured <b className="text-slate-900">₹{backtestResult.compoundingReport.finalFixedBalance.toLocaleString('en-IN')}</b> (Net Profit: +₹{backtestResult.metrics.netPnl.toLocaleString('en-IN')}).
                </div>
                <div>
                  <span className="font-bold text-emerald-700">Compounding Supercharger:</span> Reinvesting profits generated an extra <b className="text-emerald-700 font-bold">+₹{backtestResult.compoundingReport.compoundingAlpha.toLocaleString('en-IN')}</b> in wealth!
                </div>
              </div>

              {/* Monthly Compounding Ledger */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Month-by-Month Lots & Compounding Progression
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Shows exact capital at month start, how many lots were taken, trades count, profit made, and ending capital.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Month</th>
                        <th className="py-3 px-3 text-right">Start Capital</th>
                        <th className="py-3 px-3 text-center">Lots Taken</th>
                        <th className="py-3 px-3 text-right">Trades & Win%</th>
                        <th className="py-3 px-3 text-right">Points</th>
                        <th className="py-3 px-3 text-right">Compounded Profit</th>
                        <th className="py-3 px-3 text-right">End Capital</th>
                        <th className="py-3 px-3 text-center">Next Month Lots</th>
                        <th className="py-3 px-3 text-right">Monthly ROI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {backtestResult.compoundingReport.monthlyBreakdown?.map((m: any) => {
                        const startCap = m.startCapital !== undefined ? m.startCapital : (m.endCompoundedBalance - m.compoundedPnl);
                        const lotsQty = m.quantity || (m.lots * lotMultiplier);
                        const nextLotsCount = m.nextMonthLots || m.lots;
                        const nextLotsQty = m.nextMonthQuantity || (nextLotsCount * lotMultiplier);
                        const isProfit = m.compoundedPnl >= 0;

                        return (
                          <tr key={m.month} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                              {m.month}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-slate-700 font-semibold">
                              ₹{startCap.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px] shadow-2xs">
                                {m.lots} Lot{m.lots > 1 ? 's' : ''} ({lotsQty} Qty)
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-medium text-slate-700">
                              <span className="font-bold text-slate-900">{m.tradesCount} trades</span>
                              <div className="text-[10px] text-slate-400">{m.winRate}% ({m.wins}W / {m.losses}L)</div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-semibold text-slate-800">
                              {m.points >= 0 ? '+' : ''}{m.points}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-sm">
                              <span className={isProfit ? 'text-emerald-600' : 'text-rose-600'}>
                                {isProfit ? '+' : ''}₹{m.compoundedPnl.toLocaleString('en-IN')}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 text-sm">
                              ₹{m.endCompoundedBalance.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                                ➜ {nextLotsCount} Lot{nextLotsCount > 1 ? 's' : ''} ({nextLotsQty} Qty)
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold">
                              <span className={m.monthlyRoiPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                {m.monthlyRoiPct >= 0 ? '+' : ''}{m.monthlyRoiPct}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Trade Audit Ledger */}
          {activeTab === 'ledger' && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Simulated Trade Audit Ledger
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Click any trade to focus and zoom the TradingView chart on that entry candle.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="py-3 px-4">Trade ID</th>
                      <th className="py-3 px-3">Strategy</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Entry Time</th>
                      <th className="py-3 px-3 text-right">Entry Price</th>
                      <th className="py-3 px-3 text-right">SL / Target</th>
                      <th className="py-3 px-3">Exit Time</th>
                      <th className="py-3 px-3 text-right">Exit Price</th>
                      <th className="py-3 px-3">Reason</th>
                      <th className="py-3 px-3 text-right">Points</th>
                      <th className="py-3 px-3 text-right">Net P&L</th>
                      <th className="py-3 px-3 text-center">Chart</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {backtestResult.trades?.map((t: any) => {
                      const isWin = t.status === 'WIN';
                      return (
                        <tr
                          key={t.tradeId}
                          onClick={() => focusTradeOnChart(t)}
                          className={`hover:bg-slate-50/80 cursor-pointer transition-colors ${
                            focusedTradeId === t.tradeId ? 'bg-indigo-50/70' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                            {t.tradeId}
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-semibold text-slate-800">{t.strategyId}</span>
                            <div className="text-[10px] text-slate-400 truncate max-w-[120px]">{t.strategyName}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              t.type === 'BUY_CE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}>
                              {t.type}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">
                            {t.entryTime?.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-slate-900 font-semibold">
                            {t.entryPrice}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-[11px] text-slate-500">
                            {t.stopLoss} / {t.target}
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">
                            {t.exitTime?.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-slate-900 font-semibold">
                            {t.exitPrice}
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              t.exitReason === 'TARGET_HIT'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : t.exitReason === 'SL_HIT'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              {t.exitReason}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            <span className={t.points >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                              {t.points >= 0 ? '+' : ''}{t.points}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            <span className={isWin ? 'text-emerald-600' : 'text-rose-600'}>
                              {isWin ? '+' : ''}₹{t.pnl}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                focusTradeOnChart(t);
                              }}
                              className="p-1 rounded hover:bg-indigo-100 text-indigo-600 transition-colors"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      );
    })()}
    </div>
  );
};
