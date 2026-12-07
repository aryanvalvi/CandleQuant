import React, { useState } from 'react';
import type { EquityDataPoint } from '../types';

interface EquityChartProps {
  periods: Record<string, EquityDataPoint[]>;
  hwm: number;
  strategyReturnPct?: number;
  niftyReturnPct?: number;
}

export const EquityChart: React.FC<EquityChartProps> = ({ 
  periods, 
  hwm,
  strategyReturnPct = 0,
  niftyReturnPct = 0
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<string>('1M');
  const points = periods[selectedPeriod] || periods['1M'] || [];

  const maxVal = Math.max(...points.map((p) => p.strategy), hwm || 40000);
  const minVal = Math.min(...points.map((p) => p.strategy), 10000);

  // Generate SVG coordinates
  const width = 600;
  const height = 220;
  const padding = 20;

  const getCoordinates = (val: number, index: number) => {
    const x = padding + (index / (points.length - 1 || 1)) * (width - 2 * padding);
    const range = maxVal - minVal || 1;
    const y = height - padding - ((val - minVal) / range) * (height - 2 * padding);
    return { x, y };
  };

  const pathD = points.reduce((acc, curr, idx) => {
    const { x, y } = getCoordinates(curr.strategy, idx);
    return idx === 0 ? `M ${x},${y}` : `${acc} L ${x},${y}`;
  }, '');

  // Normalized NIFTY benchmark path
  const minNifty = Math.min(...points.map((p) => p.nifty));
  const maxNifty = Math.max(...points.map((p) => p.nifty));
  const niftyPathD = points.reduce((acc, curr, idx) => {
    const x = padding + (indexOrZero(idx, points.length)) * (width - 2 * padding);
    const normalizedVal = minVal + ((curr.nifty - minNifty) / (maxNifty - minNifty || 1)) * (maxVal * 0.35);
    const y = height - padding - ((normalizedVal - minVal) / (maxVal - minVal || 1)) * (height - 2 * padding);
    return idx === 0 ? `M ${x},${y}` : `${acc} L ${x},${y}`;
  }, '');

  function indexOrZero(idx: number, len: number) {
    return idx / (len - 1 || 1);
  }

  const areaD = pathD
    ? `${pathD} L ${width - padding},${height - padding} L ${padding},${height - padding} Z`
    : '';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Cumulative Equity Curve</h3>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Quant strategy returns benchmarked against buy-and-hold NIFTY index.
          </p>
        </div>

        {/* Timeframe Filter Pills */}
        <div className="flex items-center space-x-1 bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
          {['1D', '1W', '1M', 'ALL'].map((period) => (
            <button
              key={period}
              onClick={() => setSelectedPeriod(period)}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                selectedPeriod === period
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {period}
            </button>
          ))}
        </div>
      </div>

      {/* SVG Chart */}
      <div className="w-full relative my-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
          <defs>
            <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Area Fill */}
          {areaD && <path d={areaD} fill="url(#equityGrad)" />}

          {/* NIFTY Benchmark Line */}
          {niftyPathD && (
            <path
              d={niftyPathD}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          )}

          {/* CandleQuant Strategy Line */}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="#0f172a"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* End Point Dot */}
          {points.length > 0 && (
            <circle
              cx={getCoordinates(points[points.length - 1].strategy, points.length - 1).x}
              cy={getCoordinates(points[points.length - 1].strategy, points.length - 1).y}
              r="4.5"
              className="fill-emerald-500 stroke-white stroke-2"
            />
          )}
        </svg>
      </div>

      {/* Legend & High Water Mark */}
      <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-[11px] font-medium text-slate-500">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-0.5 bg-slate-900 rounded-full"></span>
            <span className="text-slate-800 font-semibold">
              CandleQuant ({strategyReturnPct >= 0 ? '+' : ''}{strategyReturnPct}%)
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-0.5 bg-slate-400 border-b border-dashed"></span>
            <span className="text-slate-500">
              NIFTY ({niftyReturnPct >= 0 ? '+' : ''}{niftyReturnPct}%)
            </span>
          </div>
        </div>

        <div className="font-mono text-slate-500">
          HWM: <strong className="text-slate-900 font-bold">₹{hwm.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
        </div>
      </div>
    </div>
  );
};
