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
  RotateCcw,
  TrendingUp,
  TrendingDown,
  AlertCircle
} from 'lucide-react';

interface LiveMarketChartProps {
  initialSymbol?: string;
  externalTicker?: any; // Live tick from dashboard ticker interval
}

// Utility to sanitize and deduplicate any time-series data for lightweight-charts
function sanitizeSeriesData<T extends { time: Time }>(data: T[]): T[] {
  if (!Array.isArray(data) || data.length === 0) return [];
  const sorted = [...data].sort((a, b) => (a.time as number) - (b.time as number));
  const unique: T[] = [];
  const seen = new Set<number>();
  for (const item of sorted) {
    const t = Number(item.time);
    if (!isNaN(t) && !seen.has(t)) {
      seen.add(t);
      unique.push(item);
    }
  }
  return unique;
}

export const LiveMarketChart: React.FC<LiveMarketChartProps> = ({
  initialSymbol = 'NIFTY',
  externalTicker
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol);
  const [loading, setLoading] = useState<boolean>(true);
  const [chartData, setChartData] = useState<any>(null);
  const [liveQuote, setLiveQuote] = useState<any>(null);
  const [chartError, setChartError] = useState<string | null>(null);

  // Overlay toggles
  const [showEMA, setShowEMA] = useState<boolean>(true);
  const [showCPR, setShowCPR] = useState<boolean>(true);
  const [showPivots, setShowPivots] = useState<boolean>(true);
  const [showPDHL, setShowPDHL] = useState<boolean>(true);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);

  // Crosshair hover info
  const [hoverInfo, setHoverInfo] = useState<{
    time: string;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);

  // Refs for Chart and Series
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<any>(null);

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

  // Store candles in a ref so we can update the active candle on every real-time tick
  const candlesRef = useRef<any[]>([]);
  const currentSymbolRef = useRef<string>(selectedSymbol);

  // Keep ref updated with current symbol
  useEffect(() => {
    currentSymbolRef.current = selectedSymbol;
  }, [selectedSymbol]);

  // Fetch full live chart data from backend
  const fetchLiveChart = async (sym: string = selectedSymbol, isInitial: boolean = false) => {
    if (isInitial) {
      setLoading(true);
      setChartError(null);
    }
    try {
      const res = await api.getLiveChart(sym);
      if (res && res.success && res.chartData) {
        // Guard against race conditions if user clicked another symbol while fetching
        if (currentSymbolRef.current === sym) {
          setChartData(res);
          if (res.quote) setLiveQuote(res.quote);
          candlesRef.current = res.chartData.candles || [];
          setChartError(null);
        }
      }
    } catch (e: any) {
      console.warn('[LiveMarketChart] Fetch error for', sym, ':', e);
      if (currentSymbolRef.current === sym) {
        setChartError(e.message || 'Error loading live candles');
      }
    } finally {
      if (isInitial && currentSymbolRef.current === sym) {
        setLoading(false);
      }
    }
  };

  // Initial load and periodic refresh of 5m candles every 15s
  useEffect(() => {
    // Reset series and chart data immediately when user switches symbols
    candlesRef.current = [];
    setChartData(null);
    setHoverInfo(null);
    setChartError(null);

    fetchLiveChart(selectedSymbol, true);

    const interval = setInterval(() => {
      fetchLiveChart(selectedSymbol, false);
    }, 15000);

    return () => clearInterval(interval);
  }, [selectedSymbol]);

  // Update active candle in real-time when external tickers change
  useEffect(() => {
    if (!externalTicker || loading) return;

    // Strictly ensure we only apply tick matching the active selected symbol!
    const symKey = selectedSymbol.toLowerCase();
    const tick = externalTicker[symKey];
    if (!tick || !tick.spot) return;

    setLiveQuote(tick);

    // Only update if chartData belongs to this symbol
    if (chartData && chartData.symbol === selectedSymbol && candleSeriesRef.current && candlesRef.current.length > 0) {
      const lastCandle = candlesRef.current[candlesRef.current.length - 1];
      const spot = Number(tick.spot);

      const updatedCandle = {
        ...lastCandle,
        high: Math.max(lastCandle.high, spot),
        low: Math.min(lastCandle.low, spot),
        close: spot,
      };

      candlesRef.current[candlesRef.current.length - 1] = updatedCandle;
      try {
        candleSeriesRef.current.update({
          time: updatedCandle.time as Time,
          open: updatedCandle.open,
          high: updatedCandle.high,
          low: updatedCandle.low,
          close: updatedCandle.close,
        });
      } catch (e) {
        // Silently catch any update errors
      }
    }
  }, [externalTicker, selectedSymbol, chartData, loading]);

  // Initialize and Render Lightweight Chart
  useEffect(() => {
    if (!chartContainerRef.current || !chartData || !chartData.chartData || chartData.symbol !== selectedSymbol) {
      return;
    }

    const container = chartContainerRef.current;

    // Safely remove any existing chart instance to prevent memory leaks and duplicate listeners
    if (chartInstanceRef.current) {
      try {
        chartInstanceRef.current.remove();
      } catch (e) {}
      chartInstanceRef.current = null;
    }

    container.innerHTML = '';

    try {
      const chart = createChart(container, {
        width: container.clientWidth || 700,
        height: 380,
        layout: {
          background: { type: ColorType.Solid, color: '#090d14' },
          textColor: '#94a3b8',
        },
        grid: {
          vertLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
          horzLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
        },
        crosshair: {
          mode: 1,
          vertLine: { color: '#64748b', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#1e293b' },
          horzLine: { color: '#64748b', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#1e293b' },
        },
        rightPriceScale: {
          borderColor: '#1e293b',
          scaleMargins: { top: 0.12, bottom: 0.15 },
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

      const rawCandles = (chartData.chartData.candles || []).map((c: any) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));

      const cleanCandles = sanitizeSeriesData(rawCandles);
      if (cleanCandles.length > 0) {
        candleSeries.setData(cleanCandles);
      }

      // 8 EMA
      const ema8Series = chart.addSeries(LineSeries, {
        color: '#3b82f6',
        lineWidth: 2,
        priceLineVisible: false,
        title: '8 EMA',
      });
      ema8SeriesRef.current = ema8Series;
      if (showEMA && chartData.chartData.ema8) {
        const cleanEma8 = sanitizeSeriesData(chartData.chartData.ema8.map((d: any) => ({ time: d.time as Time, value: d.value })));
        if (cleanEma8.length > 0) ema8Series.setData(cleanEma8);
      }

      // 20 EMA
      const ema20Series = chart.addSeries(LineSeries, {
        color: '#f97316',
        lineWidth: 2,
        priceLineVisible: false,
        title: '20 EMA',
      });
      ema20SeriesRef.current = ema20Series;
      if (showEMA && chartData.chartData.ema20) {
        const cleanEma20 = sanitizeSeriesData(chartData.chartData.ema20.map((d: any) => ({ time: d.time as Time, value: d.value })));
        if (cleanEma20.length > 0) ema20Series.setData(cleanEma20);
      }

      // CPR Levels
      const levels = chartData.chartData.levels;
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
        if (levels.pivot) {
          const cleanP = sanitizeSeriesData(levels.pivot.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (cleanP.length > 0) cprPivotSeries.setData(cleanP);
        }
        if (levels.tc) {
          const cleanTc = sanitizeSeriesData(levels.tc.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (cleanTc.length > 0) cprTcSeries.setData(cleanTc);
        }
        if (levels.bc) {
          const cleanBc = sanitizeSeriesData(levels.bc.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (cleanBc.length > 0) cprBcSeries.setData(cleanBc);
        }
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
        if (levels.r1) {
          const clean = sanitizeSeriesData(levels.r1.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) r1Series.setData(clean);
        }
        if (levels.r2) {
          const clean = sanitizeSeriesData(levels.r2.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) r2Series.setData(clean);
        }
        if (levels.s1) {
          const clean = sanitizeSeriesData(levels.s1.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) s1Series.setData(clean);
        }
        if (levels.s2) {
          const clean = sanitizeSeriesData(levels.s2.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) s2Series.setData(clean);
        }
      }

      // PDH & PDL
      const pdhSeries = chart.addSeries(LineSeries, { color: '#eab308', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDH' });
      const pdlSeries = chart.addSeries(LineSeries, { color: '#a855f7', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDL' });
      pdhSeriesRef.current = pdhSeries;
      pdlSeriesRef.current = pdlSeries;

      if (showPDHL && levels) {
        if (levels.pdh) {
          const clean = sanitizeSeriesData(levels.pdh.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) pdhSeries.setData(clean);
        }
        if (levels.pdl) {
          const clean = sanitizeSeriesData(levels.pdl.map((d: any) => ({ time: d.time as Time, value: d.value })));
          if (clean.length > 0) pdlSeries.setData(clean);
        }
      }

      // Chart Markers
      if (showMarkers && chartData.chartData.markers && chartData.chartData.markers.length > 0) {
        try {
          const markers = chartData.chartData.markers.map((m: any) => ({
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
        try {
          const candle = param.seriesData.get(candleSeries) as any;
          if (candle) {
            const dateObj = new Date((param.time as number) * 1000);
            setHoverInfo({
              time: dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
              open: candle.open,
              high: candle.high,
              low: candle.low,
              close: candle.close,
            });
          }
        } catch (e) {}
      });

      if (cleanCandles.length > 0) {
        if (cleanCandles.length > 85) {
          chart.timeScale().setVisibleLogicalRange({
            from: cleanCandles.length - 85,
            to: cleanCandles.length + 2,
          });
        } else {
          chart.timeScale().fitContent();
        }
      }
    } catch (err: any) {
      console.error('[LiveMarketChart] Render error:', err);
      setChartError(err.message || 'Error rendering chart');
    }

    const handleResize = () => {
      if (chartContainerRef.current && chartInstanceRef.current) {
        try {
          chartInstanceRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
        } catch (e) {}
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartInstanceRef.current) {
        try {
          chartInstanceRef.current.remove();
        } catch (e) {}
        chartInstanceRef.current = null;
      }
    };
  }, [chartData, selectedSymbol, showEMA, showCPR, showPivots, showPDHL, showMarkers]);

  const spot = liveQuote?.spot || 0;
  const change = liveQuote?.change || 0;
  const points = liveQuote?.points || 0;
  const isUp = change >= 0;

  return (
    <div className="bg-[#090d14] border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col justify-between relative overflow-hidden">
      {/* Top Header & Indicator Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80 mb-2">
        {/* Left: Index Selector & Live Price */}
        <div className="flex items-center space-x-3">
          {/* Index Selector Pills */}
          <div className="flex items-center space-x-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            {['NIFTY', 'BANKNIFTY', 'FINNIFTY'].map((sym) => {
              const isSelected = selectedSymbol === sym;
              return (
                <button
                  key={sym}
                  onClick={() => {
                    if (selectedSymbol !== sym) {
                      setSelectedSymbol(sym);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500 text-slate-950 shadow-xs'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {sym}
                </button>
              );
            })}
          </div>

          {/* Live Spot Price Display */}
          <div className="flex items-baseline space-x-2">
            <span className="text-lg font-bold text-white font-mono transition-colors duration-200">
              ₹{spot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className={`text-xs font-bold flex items-center space-x-0.5 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
              {isUp ? <TrendingUp className="w-3 h-3 inline" /> : <TrendingDown className="w-3 h-3 inline" />}
              <span>{isUp ? '+' : ''}{points.toFixed(2)} ({isUp ? '+' : ''}{change.toFixed(2)}%)</span>
            </span>
          </div>

          {/* Live Stream Pulse Badge */}
          <div className="hidden sm:flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>LIVE TICKS</span>
          </div>
        </div>

        {/* Right: Overlays Toggles */}
        <div className="flex items-center space-x-1.5">
          <button
            onClick={() => setShowEMA(!showEMA)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
              showEMA ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            EMA 8/20
          </button>
          <button
            onClick={() => setShowCPR(!showCPR)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
              showCPR ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            CPR
          </button>
          <button
            onClick={() => setShowPivots(!showPivots)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
              showPivots ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            R1/S1
          </button>
          <button
            onClick={() => setShowPDHL(!showPDHL)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
              showPDHL ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            PDH/PDL
          </button>
          <button
            onClick={() => setShowMarkers(!showMarkers)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
              showMarkers ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            Signals
          </button>
          <button
            onClick={() => fetchLiveChart(selectedSymbol, false)}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title="Refresh Candles"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Subheader: Hover OHLC details or Error notice */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2 font-mono h-5">
        {chartError ? (
          <div className="flex items-center space-x-1.5 text-rose-400 text-xs">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{chartError}</span>
          </div>
        ) : hoverInfo ? (
          <div className="flex items-center space-x-3">
            <span className="text-slate-300 font-semibold">{hoverInfo.time}</span>
            <span>O: <b className="text-slate-200">{hoverInfo.open}</b></span>
            <span>H: <b className="text-emerald-400">{hoverInfo.high}</b></span>
            <span>L: <b className="text-rose-400">{hoverInfo.low}</b></span>
            <span>C: <b className="text-slate-200">{hoverInfo.close}</b></span>
          </div>
        ) : (
          <div className="text-[10px] text-slate-500">
            {selectedSymbol} 5m Real-Time Candles • Hover crosshair for OHLC details
          </div>
        )}

        {chartData?.levels?.cpr && !chartError && (
          <div className="hidden md:flex items-center space-x-2 text-[10px]">
            <span className="text-sky-400 font-semibold">CPR:</span>
            <span>TC {chartData.levels.cpr.tc}</span>
            <span>•</span>
            <span className="text-sky-300 font-bold">P {chartData.levels.cpr.pivot}</span>
            <span>•</span>
            <span>BC {chartData.levels.cpr.bc}</span>
          </div>
        )}
      </div>

      {/* Lightweight Charts Canvas */}
      <div className="relative w-full h-[380px] rounded-xl overflow-hidden bg-slate-950/40">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-2xs z-20">
            <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold">
              <RotateCcw className="w-4 h-4 animate-spin" />
              <span>Streaming {selectedSymbol} live candles...</span>
            </div>
          </div>
        )}
        <div ref={chartContainerRef} className="w-full h-full" />
      </div>
    </div>
  );
};
