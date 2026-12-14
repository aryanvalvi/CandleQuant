import React, { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  LineStyle,
  ColorType,
  createSeriesMarkers,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { Play, Save, Trash2, Plus, Sparkles, Link2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../services/api';

const LEVELS = ['PDH', 'PDL', 'PDC', 'CPR_TOP', 'CPR_BOTTOM', 'PIVOT', 'R1', 'R2', 'R3', 'R4', 'S1', 'S2', 'S3', 'S4'];
const CMPS = ['>', '>=', '<', '<=', 'crossesAbove', 'crossesBelow', 'near'];
const SOURCES = ['CANDLE', 'EMA8', 'EMA20', ...LEVELS];

const candle = (field: string, at: number | 'first' = 0) => ({ type: 'candle', field, at, add: 0 });
const level = (name: string, add = 0) => ({ type: 'level', name, add });
const cmp = (left: any, op: string, right: any, tolerance = 12) => ({ type: 'compare', left, cmp: op, right, tolerance });

const BLOCKS: Record<string, any> = {
  'Green Candle': cmp(candle('close'), '>', candle('open')),
  'Red Candle': cmp(candle('close'), '<', candle('open')),
  'Green OR Red (Any)': {
    type: 'group',
    match: 'OR',
    conditions: [cmp(candle('close'), '>', candle('open')), cmp(candle('close'), '<', candle('open'))],
  },
  'Crosses Above Level': cmp(candle('close'), 'crossesAbove', level('PDH')),
  'Crosses Below Level': cmp(candle('close'), 'crossesBelow', level('PDL')),
  'Touches Level (Near)': cmp(candle('low'), 'near', level('CPR_BOTTOM'), 12),
  'Close Above 20 EMA': cmp(candle('close'), '>', { type: 'ema', period: 20, add: 0 }),
  'N Candles Below Level': { type: 'count', lookback: 20, min: 4, condition: cmp(candle('close'), '<=', level('PDL')) },
};

const smartTemplate = (bull: boolean) => ({
  type: 'smart',
  buffer: 5,
  minRisk: 10,
  maxRisk: 80,
  sources: ['CANDLE', 'EMA8', 'EMA20', 'CPR_TOP', 'CPR_BOTTOM', 'PIVOT', bull ? 'PDH' : 'PDL', bull ? 'S1' : 'R1'],
});

const odTemplate = (bull: boolean) => ({
  direction: bull ? 'BULLISH' : 'BEARISH',
  match: 'AND',
  conditions: [
    {
      type: 'group',
      match: 'OR',
      conditions: [cmp(candle('close'), '>', candle('open')), cmp(candle('close'), '<', candle('open'))],
    },
    cmp(candle(bull ? 'high' : 'low'), bull ? 'crossesAbove' : 'crossesBelow', level(bull ? 'PDH' : 'PDL')),
  ],
  stopLoss: smartTemplate(bull),
  target: { minRR: 0.5, count: 2 },
  riskReward: 2,
  window: { from: '09:15', to: '09:30' },
});

const emptyDef = {
  direction: 'BULLISH',
  match: 'AND',
  conditions: [],
  stopLoss: smartTemplate(true),
  target: { minRR: 1, count: 2 },
  riskReward: 2,
  window: { from: '09:15', to: '14:30' },
};

function OperandEditor({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  const set = (patch: any) => onChange({ ...value, ...patch });
  const reset = (type: string) => {
    const map: Record<string, any> = {
      candle: candle('close'),
      level: level('PDH'),
      ema: { type: 'ema', period: 20, add: 0 },
      number: { type: 'number', value: 0 },
    };
    onChange(map[type]);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <select className="border border-slate-200 rounded px-1.5 py-1 bg-white" value={value.type} onChange={(e) => reset(e.target.value)}>
        {['candle', 'level', 'ema', 'number'].map((t) => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>

      {value.type === 'candle' && (
        <>
          <select className="border border-slate-200 rounded px-1.5 py-1 bg-white" value={value.field} onChange={(e) => set({ field: e.target.value })}>
            {['open', 'high', 'low', 'close'].map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <select
            className="border border-slate-200 rounded px-1.5 py-1 bg-white"
            value={String(value.at)}
            onChange={(e) => set({ at: e.target.value === 'first' ? 'first' : Number(e.target.value) })}
          >
            {['0', '1', '2', '3', 'first'].map((idx) => <option key={idx} value={idx}>{idx === '0' ? 'curr (0)' : idx}</option>)}
          </select>
        </>
      )}

      {value.type === 'level' && (
        <select className="border border-slate-200 rounded px-1.5 py-1 bg-white" value={value.name} onChange={(e) => set({ name: e.target.value })}>
          {LEVELS.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
        </select>
      )}

      {value.type === 'ema' && (
        <input
          type="number"
          className="w-14 border border-slate-200 rounded px-1.5 py-1 bg-white"
          value={value.period}
          onChange={(e) => set({ period: Number(e.target.value) })}
        />
      )}

      {value.type === 'number' ? (
        <input
          type="number"
          className="w-20 border border-slate-200 rounded px-1.5 py-1 bg-white"
          value={value.value}
          onChange={(e) => set({ value: Number(e.target.value) })}
        />
      ) : (
        <span className="inline-flex items-center gap-1 text-slate-500">
          +
          <input
            type="number"
            className="w-14 border border-slate-200 rounded px-1.5 py-1 bg-white text-slate-900"
            value={value.add || 0}
            onChange={(e) => set({ add: Number(e.target.value) })}
          />
        </span>
      )}
    </span>
  );
}

function ConditionEditor({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  const set = (patch: any) => onChange({ ...value, ...patch });

  if (value.type === 'group') {
    return (
      <div className="space-y-2 border-l-2 border-indigo-400 pl-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
          <span>Group Match:</span>
          <select className="border border-indigo-200 rounded px-1.5 py-0.5 bg-indigo-50" value={value.match} onChange={(e) => set({ match: e.target.value })}>
            <option value="OR">OR (Any)</option>
            <option value="AND">AND (All)</option>
          </select>
        </div>
        {value.conditions.map((sub: any, idx: number) => (
          <div key={idx} className="flex items-center gap-2">
            <ConditionEditor
              value={sub}
              onChange={(next) => set({ conditions: value.conditions.map((x: any, j: number) => (j === idx ? next : x)) })}
            />
          </div>
        ))}
      </div>
    );
  }

  if (value.type === 'count') {
    return (
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span>At least</span>
          <input type="number" className="w-12 border border-slate-200 rounded px-1 py-0.5" value={value.min} onChange={(e) => set({ min: Number(e.target.value) })} />
          <span>of last</span>
          <input type="number" className="w-14 border border-slate-200 rounded px-1 py-0.5" value={value.lookback} onChange={(e) => set({ lookback: Number(e.target.value) })} />
          <span>candles:</span>
        </div>
        <ConditionEditor value={value.condition} onChange={(condition) => set({ condition })} />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <OperandEditor value={value.left} onChange={(left) => set({ left })} />
      <select className="border border-slate-200 rounded px-1.5 py-1 bg-slate-50 font-semibold" value={value.cmp} onChange={(e) => set({ cmp: e.target.value })}>
        {CMPS.map((op) => <option key={op} value={op}>{op}</option>)}
      </select>
      <OperandEditor value={value.right} onChange={(right) => set({ right })} />
      {value.cmp === 'near' && (
        <span className="inline-flex items-center gap-1 text-slate-500">
          ±
          <input type="number" className="w-14 border border-slate-200 rounded px-1.5 py-1 bg-white text-slate-900" value={value.tolerance || 10} onChange={(e) => set({ tolerance: Number(e.target.value) })} />
        </span>
      )}
    </div>
  );
}

export const StrategyBuilder: React.FC = () => {
  const [name, setName] = useState('OD Bullish Smart SL');
  const [index, setIndex] = useState('NIFTY');
  const [def, setDef] = useState<any>(odTemplate(true));
  const [saved, setSaved] = useState<any[]>([]);
  const [msg, setMsg] = useState<string>('');
  const [simResult, setSimResult] = useState<any>(null);
  const [simulating, setSimulating] = useState(false);
  const [brokerStatus, setBrokerStatus] = useState<any>(null);

  const chartRef = useRef<HTMLDivElement | null>(null);
  const chartApiRef = useRef<IChartApi | null>(null);

  const patch = (p: any) => setDef((d: any) => ({ ...d, ...p }));
  const addBlock = (key: string) => {
    if (!BLOCKS[key]) return;
    setDef((d: any) => ({
      ...d,
      conditions: [...d.conditions, { id: crypto.randomUUID(), ...structuredClone(BLOCKS[key]) }],
    }));
  };

  const loadSaved = async () => {
    try {
      const res = await api.getCustomStrategies();
      setSaved(res.strategies || []);
    } catch (e: any) {
      setMsg(e.message || 'Could not load saved strategies (check PostgreSQL DATABASE_URL)');
    }
  };

  const loadBroker = async () => {
    try {
      const res = await api.getBrokerStatus();
      setBrokerStatus(res);
    } catch (_) {}
  };

  useEffect(() => {
    loadSaved();
    loadBroker();
  }, []);

  // Render TradingView Lightweight Chart whenever simulation updates
  useEffect(() => {
    if (!chartRef.current || !simResult?.chartData?.candles?.length) return;

    if (chartApiRef.current) {
      chartApiRef.current.remove();
      chartApiRef.current = null;
    }

    const chart = createChart(chartRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' },
        textColor: '#cbd5e1',
      },
      grid: {
        vertLines: { color: 'rgba(148,163,184,0.08)' },
        horzLines: { color: 'rgba(148,163,184,0.08)' },
      },
      width: chartRef.current.clientWidth,
      height: 380,
      timeScale: { timeVisible: true, secondsVisible: false },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });

    const candles = simResult.chartData.candles.map((c: any) => ({
      time: (typeof c.time === 'number' ? c.time : Math.floor(Date.parse(c.time) / 1000)) as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(candles);

    if (simResult.chartData.ema8?.length) {
      const ema8Series = chart.addSeries(LineSeries, { color: '#38bdf8', lineWidth: 1, title: '8 EMA' });
      ema8Series.setData(simResult.chartData.ema8.map((p: any) => ({
        time: (typeof p.time === 'number' ? p.time : Math.floor(Date.parse(p.time) / 1000)) as Time,
        value: p.value,
      })));
    }

    if (simResult.chartData.ema20?.length) {
      const ema20Series = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, title: '20 EMA' });
      ema20Series.setData(simResult.chartData.ema20.map((p: any) => ({
        time: (typeof p.time === 'number' ? p.time : Math.floor(Date.parse(p.time) / 1000)) as Time,
        value: p.value,
      })));
    }

    // Plot key levels (PDH, PDL, CPR, R1, S1)
    const lv = simResult.chartData.levels || {};
    const levelStyles: Array<[string, string]> = [
      ['PDH', '#fbbf24'],
      ['PDL', '#a78bfa'],
      ['CPR_TOP', '#38bdf8'],
      ['CPR_BOTTOM', '#38bdf8'],
      ['R1', '#34d399'],
      ['S1', '#f87171'],
    ];
    for (const [key, color] of levelStyles) {
      if (Number.isFinite(lv[key])) {
        candleSeries.createPriceLine({
          price: lv[key],
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: key,
        });
      }
    }

    if (simResult.chartData.markers?.length) {
      const markers = simResult.chartData.markers.map((m: any) => ({
        ...m,
        time: (typeof m.time === 'number' ? m.time : Math.floor(Date.parse(m.time) / 1000)) as Time,
      }));
      createSeriesMarkers(candleSeries, markers);
    }

    chart.timeScale().fitContent();
    chartApiRef.current = chart;

    const handleResize = () => {
      if (chartRef.current && chartApiRef.current) {
        chartApiRef.current.applyOptions({ width: chartRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartApiRef.current = null;
    };
  }, [simResult]);

  const handleSave = async () => {
    try {
      setMsg('');
      const res = await api.saveCustomStrategy(name, def);
      setMsg(`Saved "${res.strategy.name}" v${res.strategy.version} (disabled until you toggle it ON).`);
      loadSaved();
    } catch (e: any) {
      setMsg(`Save failed: ${e.message}`);
    }
  };

  const handleSimulate = async () => {
    try {
      setSimulating(true);
      setMsg('');
      const res = await api.simulateCustomStrategy({ name, definition: def, index });
      setSimResult(res);
    } catch (e: any) {
      setMsg(`Simulation failed: ${e.message}`);
    } finally {
      setSimulating(false);
    }
  };

  const handleConnectAngel = async () => {
    try {
      const res = await api.connectAngelOne();
      if (res.url) window.location.href = res.url;
    } catch (e: any) {
      setMsg(`Angel One Connect error: ${e.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Angel One Multi-User OAuth Status + Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            Visual Strategy Builder & Chart Simulator
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Build rules with nested AND/OR logic, Smart SL (Candle, 8/20 EMA, CPR, PDH/PDL, Pivots), and simulate on 5m candles before enabling.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {brokerStatus?.connected ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4" />
              Angel One Connected ({brokerStatus.clientCode})
            </span>
          ) : (
            <button
              onClick={handleConnectAngel}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-lg cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
              {brokerStatus?.expired ? 'Reconnect Angel One (Daily Session Expired)' : 'Connect Angel One (OAuth)'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Palette: Blocks, Templates & Saved Strategies */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Starter Templates</div>
            {[
              ['OD Bullish (PDH + Smart SL)', true],
              ['OD Bearish (PDL + Smart SL)', false],
            ].map(([label, bull]) => (
              <button
                key={String(label)}
                onClick={() => { setName(String(label)); setDef(odTemplate(Boolean(bull))); }}
                className="w-full text-left text-xs font-semibold px-3 py-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Condition Blocks</div>
            {Object.keys(BLOCKS).map((k) => (
              <div
                key={k}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', k)}
                onClick={() => addBlock(k)}
                className="flex items-center justify-between text-xs font-medium px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-grab"
              >
                <span>{k}</span>
                <Plus className="w-3.5 h-3.5 text-slate-400" />
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Saved Strategies ({saved.length})</div>
            {saved.length === 0 && <div className="text-xs text-slate-400">No saved strategies yet.</div>}
            {saved.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-xs border border-slate-200 rounded-lg px-2.5 py-2">
                <button
                  onClick={() => { setName(s.name); setDef(s.definition); }}
                  className="text-left font-semibold text-slate-800 hover:text-indigo-600 truncate cursor-pointer"
                >
                  {s.name}
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={async () => { await api.toggleCustomStrategy(s.id, !s.enabled); loadSaved(); }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${s.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
                  >
                    {s.enabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    onClick={async () => { await api.deleteCustomStrategy(s.id); loadSaved(); }}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Right Canvas: Rule Builder + Smart SL + Chart Simulator */}
        <main className="lg:col-span-9 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                className="flex-1 min-w-[200px] border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold"
                placeholder="Strategy name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select className="border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold" value={index} onChange={(e) => setIndex(e.target.value)}>
                {['NIFTY', 'BANKNIFTY', 'FINNIFTY'].map((idx) => <option key={idx} value={idx}>{idx}</option>)}
              </select>
              <select className="border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold" value={def.direction} onChange={(e) => patch({ direction: e.target.value })}>
                <option value="BULLISH">BULLISH (BUY CE)</option>
                <option value="BEARISH">BEARISH (BUY PE)</option>
              </select>
              <select className="border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold" value={def.match} onChange={(e) => patch({ match: e.target.value })}>
                <option value="AND">Match ALL (AND)</option>
                <option value="OR">Match ANY (OR)</option>
              </select>
              <div className="flex items-center gap-1.5 text-xs">
                <input type="time" className="border border-slate-200 rounded-lg px-2 py-1.5" value={def.window.from} onChange={(e) => patch({ window: { ...def.window, from: e.target.value } })} />
                <span>to</span>
                <input type="time" className="border border-slate-200 rounded-lg px-2 py-1.5" value={def.window.to} onChange={(e) => patch({ window: { ...def.window, to: e.target.value } })} />
              </div>
            </div>

            {/* Drop Zone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); addBlock(e.dataTransfer.getData('text/plain')); }}
              className="border-2 border-dashed border-slate-200 rounded-xl p-4 min-h-[140px] space-y-2.5 bg-slate-50/50"
            >
              {!def.conditions.length && (
                <div className="text-xs text-slate-400 text-center py-8">
                  Drag or click blocks from the left to build your entry conditions.
                </div>
              )}
              {def.conditions.map((c: any, i: number) => (
                <div key={c.id ?? i} className="bg-white border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-3">
                  <ConditionEditor
                    value={c}
                    onChange={(next) => patch({ conditions: def.conditions.map((x: any, j: number) => (j === i ? next : x)) })}
                  />
                  <button
                    onClick={() => patch({ conditions: def.conditions.filter((_: any, j: number) => j !== i) })}
                    className="text-slate-400 hover:text-rose-600 text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            {/* Smart SL & Multi-Target Config */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={def.stopLoss?.type === 'smart'}
                  onChange={(e) =>
                    patch(
                      e.target.checked
                        ? { stopLoss: smartTemplate(def.direction === 'BULLISH'), target: def.target || { minRR: 0.5, count: 2 } }
                        : { stopLoss: candle('low', 0), riskReward: def.riskReward || 2 }
                    )
                  }
                />
                Smart SL (Auto-pick tightest support/resistance) + Next Pivot Targets
              </label>

              {def.stopLoss?.type === 'smart' ? (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    {SOURCES.map((s) => (
                      <label key={s} className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded px-2 py-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={def.stopLoss.sources.includes(s)}
                          onChange={(e) =>
                            patch({
                              stopLoss: {
                                ...def.stopLoss,
                                sources: e.target.checked
                                  ? [...def.stopLoss.sources, s]
                                  : def.stopLoss.sources.filter((x: string) => x !== s),
                              },
                            })
                          }
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-1.5">
                      Buffer (pts):
                      <input type="number" className="w-16 border border-slate-200 rounded px-2 py-1 bg-white" value={def.stopLoss.buffer} onChange={(e) => patch({ stopLoss: { ...def.stopLoss, buffer: Number(e.target.value) } })} />
                    </label>
                    <label className="flex items-center gap-1.5">
                      Min Risk:
                      <input type="number" className="w-16 border border-slate-200 rounded px-2 py-1 bg-white" value={def.stopLoss.minRisk} onChange={(e) => patch({ stopLoss: { ...def.stopLoss, minRisk: Number(e.target.value) } })} />
                    </label>
                    <label className="flex items-center gap-1.5">
                      Max Risk:
                      <input type="number" className="w-16 border border-slate-200 rounded px-2 py-1 bg-white" value={def.stopLoss.maxRisk} onChange={(e) => patch({ stopLoss: { ...def.stopLoss, maxRisk: Number(e.target.value) } })} />
                    </label>
                    <label className="flex items-center gap-1.5">
                      Min R:R (e.g. 0.5, 1, 3):
                      <input type="number" step="0.25" className="w-16 border border-slate-200 rounded px-2 py-1 bg-white" value={def.target?.minRR ?? 0.5} onChange={(e) => patch({ target: { ...def.target, minRR: Number(e.target.value) } })} />
                    </label>
                    <label className="flex items-center gap-1.5">
                      Targets Count:
                      <input type="number" min={1} max={3} className="w-14 border border-slate-200 rounded px-2 py-1 bg-white" value={def.target?.count ?? 2} onChange={(e) => patch({ target: { ...def.target, count: Number(e.target.value) } })} />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Stop Loss:</span>
                    <OperandEditor value={def.stopLoss || emptyDef.stopLoss} onChange={(stopLoss) => patch({ stopLoss })} />
                  </div>
                  <label className="flex items-center gap-1.5">
                    Fixed R:R 1 :
                    <input type="number" step="0.25" className="w-16 border border-slate-200 rounded px-2 py-1 bg-white" value={def.riskReward} onChange={(e) => patch({ riskReward: Number(e.target.value) })} />
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={handleSimulate}
                  disabled={simulating || !def.conditions.length}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-lg cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  {simulating ? 'Simulating...' : 'Simulate on Chart'}
                </button>
                <button
                  onClick={handleSave}
                  disabled={!name || !def.conditions.length}
                  className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-lg cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save Strategy
                </button>
              </div>

              {msg && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  {msg}
                </div>
              )}
            </div>
          </div>

          {/* Chart Simulation Results */}
          {simResult && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-bold text-slate-900">
                  Simulation Output — {simResult.symbol}
                  <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {simResult.dataSource}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <span className="px-2.5 py-1 rounded bg-slate-100">Trades: {simResult.summary.totalTrades}</span>
                  <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700">Win Rate: {simResult.summary.winRate}%</span>
                  <span className={`px-2.5 py-1 rounded ${simResult.summary.netPoints >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                    Net: {simResult.summary.netPoints >= 0 ? '+' : ''}{simResult.summary.netPoints} pts
                  </span>
                  <span className="px-2.5 py-1 rounded bg-indigo-50 text-indigo-700">PF: {simResult.summary.profitFactor}</span>
                  <span className="px-2.5 py-1 rounded bg-rose-50 text-rose-700">Max DD: -{simResult.summary.maxDrawdownPts} pts</span>
                </div>
              </div>

              <div ref={chartRef} className="w-full rounded-lg overflow-hidden border border-slate-800" />

              {simResult.trades?.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Dir</th>
                        <th className="py-2 pr-3">Entry</th>
                        <th className="py-2 pr-3">SL (Anchor)</th>
                        <th className="py-2 pr-3">Target</th>
                        <th className="py-2 pr-3">Exit</th>
                        <th className="py-2 pr-3">Outcome</th>
                        <th className="py-2">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {simResult.trades.map((t: any, idx: number) => (
                        <tr key={idx} className="border-b border-slate-100">
                          <td className="py-2 pr-3 font-medium">{t.dateStr}</td>
                          <td className={`py-2 pr-3 font-bold ${t.direction === 'BULLISH' ? 'text-emerald-600' : 'text-rose-600'}`}>{t.direction}</td>
                          <td className="py-2 pr-3">{t.entryPrice}</td>
                          <td className="py-2 pr-3">{t.stopLoss} ({t.slType})</td>
                          <td className="py-2 pr-3">{t.target} ({t.targetType})</td>
                          <td className="py-2 pr-3">{t.exitPrice}</td>
                          <td className="py-2 pr-3">{t.outcome}</td>
                          <td className={`py-2 font-bold ${t.points >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {t.points >= 0 ? '+' : ''}{t.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
