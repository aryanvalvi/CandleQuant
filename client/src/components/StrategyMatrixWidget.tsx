import React from 'react';
import type { StrategyItem } from '../types';

interface StrategyMatrixWidgetProps {
  strategies?: StrategyItem[];
  onViewAll?: () => void;
}

export const StrategyMatrixWidget: React.FC<StrategyMatrixWidgetProps> = ({
  strategies = [],
  onViewAll
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-bold text-slate-900 tracking-tight">Strategy Matrix</h3>
          <span className="text-[11px] font-semibold text-slate-400">Win Rate</span>
        </div>

        {/* Strategy list */}
        {strategies.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center">No strategy trades recorded</div>
        ) : (
          <div className="space-y-3.5">
            {strategies.map((strat) => (
              <div key={strat.code} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 text-[11px]">{strat.name}</span>
                  <span className="font-mono text-[11px] font-bold text-slate-700">
                    {strat.winRate}% <span className="text-slate-400">•</span> {strat.pnlText}
                  </span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-slate-900 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, strat.winRate))}%` }}
                  ></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span>Automated position sizing based on Kelly Criterion</span>
        {onViewAll && (
          <button
            onClick={onViewAll}
            className="text-emerald-600 font-bold hover:underline cursor-pointer"
          >
            All 14 →
          </button>
        )}
      </div>
    </div>
  );
};
