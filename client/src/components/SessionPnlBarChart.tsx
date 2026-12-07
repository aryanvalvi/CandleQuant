import React from 'react';
import type { SessionDayPnl } from '../types';

interface SessionPnlBarChartProps {
  record?: string;
  avgPnl?: number;
  sharpeRatio?: number;
  days?: SessionDayPnl[];
}

export const SessionPnlBarChart: React.FC<SessionPnlBarChartProps> = ({
  record = '0W - 0L',
  avgPnl = 0,
  sharpeRatio = 0,
  days = []
}) => {
  const maxAbsPnl = Math.max(...days.map((d) => Math.abs(d.pnl)), 1000);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-bold text-slate-900 tracking-tight">15-Day Session P&L</h3>
        <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
          {record}
        </span>
      </div>

      {/* Bar Chart */}
      <div className="h-28 flex items-end justify-between gap-1.5 px-1 py-2">
        {days.length === 0 ? (
          <div className="w-full text-center text-xs text-slate-400 py-6">No session trade data</div>
        ) : (
          days.map((d) => {
            const heightPct = Math.max((Math.abs(d.pnl) / maxAbsPnl) * 100, 10);
            const isWin = d.pnl >= 0;
            return (
              <div key={d.day} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                {/* Tooltip on hover */}
                <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-7 bg-slate-900 text-white text-[9px] font-mono px-1.5 py-0.5 rounded-md pointer-events-none whitespace-nowrap z-10 shadow-xs">
                  {isWin ? '+' : ''}₹{d.pnl.toLocaleString('en-IN')}
                </div>

                {/* Bar */}
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-xs transition-all ${
                    d.isCurrent
                      ? 'bg-emerald-500 ring-2 ring-emerald-200'
                      : isWin
                      ? 'bg-slate-200 group-hover:bg-slate-300'
                      : 'bg-red-200 group-hover:bg-red-300'
                  }`}
                ></div>

                {/* Day Label */}
                <span className={`text-[9px] font-mono mt-1 ${d.isCurrent ? 'font-bold text-emerald-600' : 'text-slate-400'}`}>
                  {d.day}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Footer stats */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
        <span>
          Avg: <strong className="text-slate-800 font-mono font-bold">
            {avgPnl >= 0 ? '+' : ''}₹{avgPnl.toLocaleString('en-IN')}
          </strong>
        </span>
        <span>
          Sharpe: <strong className="text-slate-800 font-mono font-bold">{sharpeRatio.toFixed(2)}</strong>
        </span>
      </div>
    </div>
  );
};
