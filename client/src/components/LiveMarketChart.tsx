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
  type IPriceLine,
  type Time
} from 'lightweight-charts';
import {
  RotateCcw,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Sun,
  Moon,
  Plus,
  Trash2,
  Crosshair,
  SlidersHorizontal,
  Layers,
  ArrowDownToLine,
  ArrowUpFromLine,
  PanelLeftClose,
  PanelLeftOpen,
  Check
} from 'lucide-react';

interface LiveMarketChartProps {
  initialSymbol?: string;
  externalTicker?: any; // Live tick from dashboard ticker interval
}

interface CustomSRLevel {
  id: string;
  symbol: string;
  type: 'SUPPORT' | 'RESISTANCE';
  price: number;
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

  // Day Light Mode toggle
  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cq_chart_light_mode') === 'true';
    } catch {
      return false;
    }
  });

  // Overlay toggles
  const [showEMA, setShowEMA] = useState<boolean>(true);
  const [showCPR, setShowCPR] = useState<boolean>(true);
  const [showPivots, setShowPivots] = useState<boolean>(true);
  const [showPDHL, setShowPDHL] = useState<boolean>(true);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);

  // Support & Resistance drawing tools
  const [drawMode, setDrawMode] = useState<'none' | 'SUPPORT' | 'RESISTANCE'>('none');
  const [manualSRInput, setManualSRInput] = useState<string>('');
  const [indicatorsOpen, setIndicatorsOpen] = useState<boolean>(false);
  const [toolsOpen, setToolsOpen] = useState<boolean>(true);
  const [pricePopoverOpen, setPricePopoverOpen] = useState<boolean>(false);
  const [levelsPopoverOpen, setLevelsPopoverOpen] = useState<boolean>(false);
  const [customSRLevels, setCustomSRLevels] = useState<CustomSRLevel[]>(() => {
    try {
      const saved = localStorage.getItem('cq_custom_sr_levels');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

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
  const customPriceLinesRef = useRef<IPriceLine[]>([]);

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

  // Store candles & zoom state so 15s refreshes NEVER reset user zoom/scroll
  const candlesRef = useRef<any[]>([]);
  const currentSymbolRef = useRef<string>(selectedSymbol);
  const hasSetInitialZoomRef = useRef<string | null>(null);
  const drawModeRef = useRef<'none' | 'SUPPORT' | 'RESISTANCE'>(drawMode);

  useEffect(() => {
    currentSymbolRef.current = selectedSymbol;
  }, [selectedSymbol]);

  useEffect(() => {
    drawModeRef.current = drawMode;
  }, [drawMode]);

  useEffect(() => {
    try {
      localStorage.setItem('cq_chart_light_mode', String(isLightMode));
    } catch {}
  }, [isLightMode]);

  useEffect(() => {
    try {
      localStorage.setItem('cq_custom_sr_levels', JSON.stringify(customSRLevels));
    } catch {}
  }, [customSRLevels]);

  const addCustomSRLevel = (type: 'SUPPORT' | 'RESISTANCE', priceVal: number) => {
    if (!priceVal || isNaN(priceVal) || priceVal <= 0) return;
    const rounded = Number(priceVal.toFixed(2));
    setCustomSRLevels((prev) => [
      ...prev,
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        symbol: currentSymbolRef.current,
        type,
        price: rounded,
      },
    ]);
  };

  const removeCustomSRLevel = (id: string) => {
    setCustomSRLevels((prev) => prev.filter((l) => l.id !== id));
  };

  const clearSymbolSRLevels = () => {
    setCustomSRLevels((prev) => prev.filter((l) => l.symbol !== selectedSymbol));
  };

  // Fetch full live chart data from backend
  const fetchLiveChart = async (sym: string = selectedSymbol, isInitial: boolean = false) => {
    if (isInitial) {
      setLoading(true);
      setChartError(null);
    }
    try {
      const res = await api.getLiveChart(sym);
      if (res && res.success && res.chartData) {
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
    candlesRef.current = [];
    hasSetInitialZoomRef.current = null;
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

    const symKey = selectedSymbol.toLowerCase();
    const tick = externalTicker[symKey];
    if (!tick || !tick.spot) return;

    setLiveQuote(tick);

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
      } catch (e) {}
    }
  }, [externalTicker, selectedSymbol, chartData, loading]);

  // 1. Create Chart Instance ONCE per symbol (never destroyed on 15s refreshes!)
  useEffect(() => {
    if (!chartContainerRef.current) return;
    const container = chartContainerRef.current;

    if (chartInstanceRef.current) {
      try {
        chartInstanceRef.current.remove();
      } catch (e) {}
      chartInstanceRef.current = null;
    }
    container.innerHTML = '';
    markersPluginRef.current = null;
    customPriceLinesRef.current = [];

    const chart = createChart(container, {
      width: container.clientWidth || 700,
      height: 380,
      layout: {
        background: { type: ColorType.Solid, color: isLightMode ? '#ffffff' : '#090d14' },
        textColor: isLightMode ? '#334155' : '#94a3b8',
      },
      grid: {
        vertLines: { color: isLightMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
        horzLines: { color: isLightMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
      },
      crosshair: {
        mode: 1,
        vertLine: { color: '#64748b', width: 1, style: LineStyle.Dashed, labelBackgroundColor: isLightMode ? '#334155' : '#1e293b' },
        horzLine: { color: '#64748b', width: 1, style: LineStyle.Dashed, labelBackgroundColor: isLightMode ? '#334155' : '#1e293b' },
      },
      rightPriceScale: {
        borderColor: isLightMode ? '#e2e8f0' : '#1e293b',
        scaleMargins: { top: 0.12, bottom: 0.15 },
      },
      timeScale: {
        borderColor: isLightMode ? '#e2e8f0' : '#1e293b',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartInstanceRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });
    candleSeriesRef.current = candleSeries;

    ema8SeriesRef.current = chart.addSeries(LineSeries, {
      color: '#3b82f6',
      lineWidth: 2,
      priceLineVisible: false,
      title: '8 EMA',
    });
    ema20SeriesRef.current = chart.addSeries(LineSeries, {
      color: '#f97316',
      lineWidth: 2,
      priceLineVisible: false,
      title: '20 EMA',
    });

    cprPivotSeriesRef.current = chart.addSeries(LineSeries, { color: '#0ea5e9', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'Pivot' });
    cprTcSeriesRef.current = chart.addSeries(LineSeries, { color: '#38bdf8', lineStyle: LineStyle.Dotted, lineWidth: 1, priceLineVisible: false, title: 'TC' });
    cprBcSeriesRef.current = chart.addSeries(LineSeries, { color: '#38bdf8', lineStyle: LineStyle.Dotted, lineWidth: 1, priceLineVisible: false, title: 'BC' });

    r1SeriesRef.current = chart.addSeries(LineSeries, { color: '#22c55e', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'R1' });
    r2SeriesRef.current = chart.addSeries(LineSeries, { color: '#16a34a', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'R2' });
    s1SeriesRef.current = chart.addSeries(LineSeries, { color: '#ef4444', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'S1' });
    s2SeriesRef.current = chart.addSeries(LineSeries, { color: '#dc2626', lineStyle: LineStyle.Dotted, lineWidth: 2, priceLineVisible: false, title: 'S2' });

    pdhSeriesRef.current = chart.addSeries(LineSeries, { color: '#eab308', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDH' });
    pdlSeriesRef.current = chart.addSeries(LineSeries, { color: '#a855f7', lineStyle: LineStyle.Dashed, lineWidth: 1, priceLineVisible: false, title: 'PDL' });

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

    // Click handler for Support / Resistance drawing tool
    chart.subscribeClick((param) => {
      if (drawModeRef.current === 'none' || !param.point || !candleSeriesRef.current) return;
      const clickedPrice = candleSeriesRef.current.coordinateToPrice(param.point.y);
      if (clickedPrice !== null && !isNaN(clickedPrice) && clickedPrice > 0) {
        addCustomSRLevel(drawModeRef.current, Number(clickedPrice));
        setDrawMode('none');
      }
    });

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
  }, [selectedSymbol]);

  // 2. Apply Day/Light vs Dark Theme dynamically without resetting zoom
  useEffect(() => {
    if (!chartInstanceRef.current) return;
    try {
      chartInstanceRef.current.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: isLightMode ? '#ffffff' : '#090d14' },
          textColor: isLightMode ? '#334155' : '#94a3b8',
        },
        grid: {
          vertLines: { color: isLightMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
          horzLines: { color: isLightMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
        },
        crosshair: {
          vertLine: { labelBackgroundColor: isLightMode ? '#334155' : '#1e293b' },
          horzLine: { labelBackgroundColor: isLightMode ? '#334155' : '#1e293b' },
        },
        rightPriceScale: { borderColor: isLightMode ? '#e2e8f0' : '#1e293b' },
        timeScale: { borderColor: isLightMode ? '#e2e8f0' : '#1e293b' },
      });
    } catch (e) {}
  }, [isLightMode]);

  // 3. Update Series Data In-Place (preserves user zoom & pan across 15s refreshes!)
  useEffect(() => {
    const chart = chartInstanceRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries || !chartData || !chartData.chartData || chartData.symbol !== selectedSymbol) {
      return;
    }

    try {
      // Save user's current zoom/scroll range before updating data
      const prevLogicalRange = hasSetInitialZoomRef.current === selectedSymbol
        ? chart.timeScale().getVisibleLogicalRange()
        : null;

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

      // EMAs
      if (ema8SeriesRef.current) {
        ema8SeriesRef.current.setData(
          showEMA && chartData.chartData.ema8
            ? sanitizeSeriesData(chartData.chartData.ema8.map((d: any) => ({ time: d.time as Time, value: d.value })))
            : []
        );
      }
      if (ema20SeriesRef.current) {
        ema20SeriesRef.current.setData(
          showEMA && chartData.chartData.ema20
            ? sanitizeSeriesData(chartData.chartData.ema20.map((d: any) => ({ time: d.time as Time, value: d.value })))
            : []
        );
      }

      // CPR
      const levels = chartData.chartData.levels;
      const setLine = (ref: React.RefObject<ISeriesApi<'Line'> | null>, enabled: boolean, pts?: any[]) => {
        if (!ref.current) return;
        ref.current.setData(
          enabled && pts
            ? sanitizeSeriesData(pts.map((d: any) => (d.value !== undefined ? { time: d.time as Time, value: d.value } : { time: d.time as Time })))
            : []
        );
      };

      setLine(cprPivotSeriesRef, showCPR, levels?.pivot);
      setLine(cprTcSeriesRef, showCPR, levels?.tc);
      setLine(cprBcSeriesRef, showCPR, levels?.bc);
      setLine(r1SeriesRef, showPivots, levels?.r1);
      setLine(r2SeriesRef, showPivots, levels?.r2);
      setLine(s1SeriesRef, showPivots, levels?.s1);
      setLine(s2SeriesRef, showPivots, levels?.s2);
      setLine(pdhSeriesRef, showPDHL, levels?.pdh);
      setLine(pdlSeriesRef, showPDHL, levels?.pdl);

      // Markers
      if (markersPluginRef.current) {
        try {
          markersPluginRef.current.setMarkers([]);
        } catch (e) {}
      }
      if (showMarkers && chartData.chartData.markers && chartData.chartData.markers.length > 0) {
        try {
          const markers = chartData.chartData.markers.map((m: any) => ({
            time: m.time as Time,
            position: m.position,
            color: m.color,
            shape: m.shape,
            text: m.text,
          }));
          if (!markersPluginRef.current) {
            markersPluginRef.current = createSeriesMarkers(candleSeries, markers);
          } else {
            markersPluginRef.current.setMarkers(markers);
          }
        } catch (e) {}
      }

      // Set initial zoom ONCE per symbol, otherwise restore user's zoom/pan!
      if (hasSetInitialZoomRef.current !== selectedSymbol && cleanCandles.length > 0) {
        hasSetInitialZoomRef.current = selectedSymbol;
        if (cleanCandles.length > 85) {
          chart.timeScale().setVisibleLogicalRange({
            from: cleanCandles.length - 85,
            to: cleanCandles.length + 2,
          });
        } else {
          chart.timeScale().fitContent();
        }
      } else if (prevLogicalRange) {
        chart.timeScale().setVisibleLogicalRange(prevLogicalRange);
      }
    } catch (err: any) {
      console.error('[LiveMarketChart] Update error:', err);
      setChartError(err.message || 'Error updating chart');
    }
  }, [chartData, selectedSymbol, showEMA, showCPR, showPivots, showPDHL, showMarkers]);

  // 4. Render Custom Support & Resistance Price Lines
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    // Remove previous custom price lines
    for (const pl of customPriceLinesRef.current) {
      try {
        candleSeries.removePriceLine(pl);
      } catch (e) {}
    }
    customPriceLinesRef.current = [];

    const symbolLevels = customSRLevels.filter((l) => l.symbol === selectedSymbol);
    for (const lvl of symbolLevels) {
      try {
        const line = candleSeries.createPriceLine({
          price: lvl.price,
          color: lvl.type === 'SUPPORT' ? '#10b981' : '#f43f5e',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: lvl.type === 'SUPPORT' ? 'SUP' : 'RES',
        });
        customPriceLinesRef.current.push(line);
      } catch (e) {}
    }
  }, [customSRLevels, selectedSymbol, chartData]);

  const spot = liveQuote?.spot || 0;
  const change = liveQuote?.change || 0;
  const points = liveQuote?.points || 0;
  const isUp = change >= 0;
  const symbolSRLevels = customSRLevels.filter((l) => l.symbol === selectedSymbol);

  return (
    <div
      className={`rounded-2xl p-5 shadow-xl flex flex-col justify-between relative overflow-hidden border transition-colors ${
        isLightMode
          ? 'bg-white border-slate-200 text-slate-900'
          : 'bg-[#090d14] border-slate-800 text-white'
      }`}
    >
      {/* Top Header & Indicator Controls */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b mb-2 ${
          isLightMode ? 'border-slate-200' : 'border-slate-800/80'
        }`}
      >
        {/* Left: Index Selector & Live Price */}
        <div className="flex items-center space-x-3">
          <div
            className={`flex items-center space-x-0.5 p-0.5 rounded-lg border ${
              isLightMode ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'
            }`}
          >
            {['NIFTY', 'BANKNIFTY', 'FINNIFTY'].map((sym) => {
              const isSelected = selectedSymbol === sym;
              return (
                <button
                  key={sym}
                  onClick={() => {
                    if (selectedSymbol !== sym) setSelectedSymbol(sym);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold tracking-tight transition-colors cursor-pointer ${
                    isSelected
                      ? isLightMode
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-700 text-white'
                      : isLightMode
                        ? 'text-slate-600 hover:text-slate-900 hover:bg-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                  }`}
                >
                  {sym}
                </button>
              );
            })}
          </div>

          <div className="flex items-baseline space-x-2">
            <span className={`text-base font-bold font-mono ${isLightMode ? 'text-slate-900' : 'text-white'}`}>
              ₹{spot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className={`text-xs font-semibold flex items-center space-x-0.5 ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>
              {isUp ? <TrendingUp className="w-3 h-3 inline" /> : <TrendingDown className="w-3 h-3 inline" />}
              <span>{isUp ? '+' : ''}{points.toFixed(2)} ({isUp ? '+' : ''}{change.toFixed(2)}%)</span>
            </span>
          </div>
        </div>

        {/* Right: Clean TradingView-style Controls (No gimmicky colors) */}
        <div className="flex items-center space-x-1.5 relative">
          {/* Indicators Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIndicatorsOpen((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center space-x-1.5 border transition-colors cursor-pointer ${
                isLightMode
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  : 'bg-slate-900 text-slate-200 border-slate-800 hover:bg-slate-800'
              }`}
              title="Indicators & Overlays"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Indicators</span>
            </button>

            {indicatorsOpen && (
              <div
                className={`absolute right-0 mt-1.5 w-48 rounded-lg border shadow-xl p-1.5 z-30 ${
                  isLightMode
                    ? 'bg-white border-slate-200 text-slate-800'
                    : 'bg-[#131722] border-slate-800 text-slate-200'
                }`}
              >
                {[
                  { label: 'EMA 8 / 20', active: showEMA, toggle: () => setShowEMA(!showEMA) },
                  { label: 'CPR (TC / P / BC)', active: showCPR, toggle: () => setShowCPR(!showCPR) },
                  { label: 'Pivots (R1 / S1)', active: showPivots, toggle: () => setShowPivots(!showPivots) },
                  { label: 'PDH / PDL', active: showPDHL, toggle: () => setShowPDHL(!showPDHL) },
                  { label: 'Entry Signals', active: showMarkers, toggle: () => setShowMarkers(!showMarkers) },
                ].map((ind) => (
                  <button
                    key={ind.label}
                    onClick={ind.toggle}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      isLightMode ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                    }`}
                  >
                    <span>{ind.label}</span>
                    {ind.active && <Check className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Theme Toggle (Icon only) */}
          <button
            onClick={() => setIsLightMode(!isLightMode)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              isLightMode
                ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white'
            }`}
            title={isLightMode ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          >
            {isLightMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          {/* Refresh Candles */}
          <button
            onClick={() => fetchLiveChart(selectedSymbol, false)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              isLightMode
                ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white'
            }`}
            title="Refresh Candles"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Subheader: Hover OHLC details or Error notice */}
      <div className={`flex items-center justify-between text-[11px] mb-2 font-mono h-5 ${isLightMode ? 'text-slate-600' : 'text-slate-400'}`}>
        {chartError ? (
          <div className="flex items-center space-x-1.5 text-rose-500 text-xs">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{chartError}</span>
          </div>
        ) : hoverInfo ? (
          <div className="flex items-center space-x-3">
            <span className={`font-semibold ${isLightMode ? 'text-slate-800' : 'text-slate-300'}`}>{hoverInfo.time}</span>
            <span>O: <b className={isLightMode ? 'text-slate-900' : 'text-slate-200'}>{hoverInfo.open}</b></span>
            <span>H: <b className="text-emerald-500">{hoverInfo.high}</b></span>
            <span>L: <b className="text-rose-500">{hoverInfo.low}</b></span>
            <span>C: <b className={isLightMode ? 'text-slate-900' : 'text-slate-200'}>{hoverInfo.close}</b></span>
          </div>
        ) : (
          <div className="text-[10px] text-slate-500">
            {selectedSymbol} • 5m {drawMode !== 'none' ? `• Click chart to place ${drawMode.toLowerCase()} level` : ''}
          </div>
        )}

        {chartData?.levels?.cpr && !chartError && (
          <div className="hidden md:flex items-center space-x-2 text-[10px] text-slate-400">
            <span className="font-semibold">CPR</span>
            <span>TC {chartData.levels.cpr.tc}</span>
            <span>•</span>
            <span className={isLightMode ? 'text-slate-700 font-semibold' : 'text-slate-200 font-semibold'}>P {chartData.levels.cpr.pivot}</span>
            <span>•</span>
            <span>BC {chartData.levels.cpr.bc}</span>
          </div>
        )}
      </div>

      {/* TradingView-style Body: Left Icon-Only Toolbar + Chart Canvas */}
      <div className="flex gap-2 items-stretch">
        {/* Left Vertical Drawing Toolbar (Icons only, text only on hover, no gimmicky colors) */}
        <div
          className={`flex flex-col items-center py-1.5 px-1 rounded-xl border shrink-0 transition-all relative ${
            isLightMode ? 'bg-slate-50 border-slate-200' : 'bg-[#131722] border-slate-800'
          }`}
        >
          {/* Collapse / Open Toolbar Toggle */}
          <button
            onClick={() => {
              setToolsOpen((prev) => !prev);
              setPricePopoverOpen(false);
              setLevelsPopoverOpen(false);
            }}
            className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
              isLightMode ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            {toolsOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
              {toolsOpen ? 'Hide Tools' : 'Show Tools'}
            </span>
          </button>

          {toolsOpen && (
            <div className="flex flex-col items-center space-y-1 mt-1 pt-1 border-t border-slate-700/30">
              {/* Crosshair / Default */}
              <button
                onClick={() => setDrawMode('none')}
                className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                  drawMode === 'none'
                    ? isLightMode
                      ? 'bg-slate-200 text-slate-900'
                      : 'bg-slate-800 text-white'
                    : isLightMode
                      ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                  Crosshair
                </span>
              </button>

              {/* Draw Support */}
              <button
                onClick={() => setDrawMode(drawMode === 'SUPPORT' ? 'none' : 'SUPPORT')}
                className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                  drawMode === 'SUPPORT'
                    ? isLightMode
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-700 text-white'
                    : isLightMode
                      ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                  Draw Support
                </span>
              </button>

              {/* Draw Resistance */}
              <button
                onClick={() => setDrawMode(drawMode === 'RESISTANCE' ? 'none' : 'RESISTANCE')}
                className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                  drawMode === 'RESISTANCE'
                    ? isLightMode
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-700 text-white'
                    : isLightMode
                      ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <ArrowUpFromLine className="w-4 h-4" />
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                  Draw Resistance
                </span>
              </button>

              {/* Add Price Level Popover Trigger */}
              <div className="relative">
                <button
                  onClick={() => {
                    setPricePopoverOpen((prev) => !prev);
                    setLevelsPopoverOpen(false);
                  }}
                  className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                    pricePopoverOpen
                      ? isLightMode
                        ? 'bg-slate-200 text-slate-900'
                        : 'bg-slate-800 text-white'
                      : isLightMode
                        ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                    Add Price Level
                  </span>
                </button>

                {pricePopoverOpen && (
                  <div
                    className={`absolute left-full ml-2 top-0 p-2 rounded-lg border shadow-xl flex items-center space-x-1.5 z-30 ${
                      isLightMode ? 'bg-white border-slate-200' : 'bg-[#131722] border-slate-800'
                    }`}
                  >
                    <input
                      type="number"
                      step="0.5"
                      value={manualSRInput}
                      onChange={(e) => setManualSRInput(e.target.value)}
                      placeholder="Price..."
                      className={`w-24 px-2 py-1 rounded border font-mono text-[11px] focus:outline-none ${
                        isLightMode
                          ? 'bg-slate-50 border-slate-300 text-slate-900'
                          : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                    <button
                      onClick={() => {
                        const p = parseFloat(manualSRInput);
                        if (p > 0) {
                          addCustomSRLevel(p <= spot ? 'SUPPORT' : 'RESISTANCE', p);
                          setManualSRInput('');
                          setPricePopoverOpen(false);
                        }
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        isLightMode ? 'bg-slate-900 text-white' : 'bg-slate-700 text-white'
                      }`}
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              {/* Active Drawn Levels Popover Trigger */}
              {symbolSRLevels.length > 0 && (
                <div className="relative">
                  <button
                    onClick={() => {
                      setLevelsPopoverOpen((prev) => !prev);
                      setPricePopoverOpen(false);
                    }}
                    className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                      levelsPopoverOpen
                        ? isLightMode
                          ? 'bg-slate-200 text-slate-900'
                          : 'bg-slate-800 text-white'
                        : isLightMode
                          ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                      Active Levels ({symbolSRLevels.length})
                    </span>
                  </button>

                  {levelsPopoverOpen && (
                    <div
                      className={`absolute left-full ml-2 top-0 w-44 p-1.5 rounded-lg border shadow-xl z-30 space-y-1 ${
                        isLightMode ? 'bg-white border-slate-200 text-slate-800' : 'bg-[#131722] border-slate-800 text-slate-200'
                      }`}
                    >
                      {symbolSRLevels.map((lvl) => (
                        <div
                          key={lvl.id}
                          className={`flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono ${
                            isLightMode ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
                          }`}
                        >
                          <span>{lvl.type === 'SUPPORT' ? 'S' : 'R'} · {lvl.price}</span>
                          <button
                            onClick={() => removeCustomSRLevel(lvl.id)}
                            className="text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Clear All Levels */}
              {symbolSRLevels.length > 0 && (
                <button
                  onClick={() => {
                    clearSymbolSRLevels();
                    setLevelsPopoverOpen(false);
                  }}
                  className={`group relative p-2 rounded-lg transition-colors cursor-pointer ${
                    isLightMode
                      ? 'text-slate-500 hover:text-rose-600 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-rose-400 hover:bg-slate-800'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-medium shadow-md z-30">
                    Clear All Levels
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Lightweight Charts Canvas */}
        <div
          className={`relative flex-1 h-[380px] rounded-xl overflow-hidden ${
            drawMode !== 'none' ? 'cursor-crosshair ring-1 ring-slate-400/60' : ''
          } ${isLightMode ? 'bg-white border border-slate-200' : 'bg-slate-950/40'}`}
        >
          {loading && (
            <div
              className={`absolute inset-0 flex items-center justify-center backdrop-blur-2xs z-20 ${
                isLightMode ? 'bg-white/70' : 'bg-slate-950/60'
              }`}
            >
              <div className="flex items-center space-x-2 text-slate-400 text-xs font-medium">
                <RotateCcw className="w-4 h-4 animate-spin" />
                <span>Loading {selectedSymbol} candles...</span>
              </div>
            </div>
          )}
          <div ref={chartContainerRef} className="w-full h-full" />
        </div>
      </div>
    </div>
  );
};
