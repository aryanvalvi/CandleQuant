import React from 'react';
import type { SignalItem } from '../types';

interface LiveSignalFeedProps {
  signals?: SignalItem[];
}

export const LiveSignalFeed: React.FC<LiveSignalFeedProps> = ({
  signals = []
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between h-full">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-xs font-bold text-slate-900 tracking-tight">Live Signal Feed</h3>
          <span className="flex items-center space-x-1 text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>● Active</span>
          </span>
        </div>
        <p className="text-[11px] text-slate-400 font-medium mb-3">
          Multi-timeframe algorithmic detection logs.
        </p>

        {/* Feed List */}
        {signals.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center">No active signals currently flagged</div>
        ) : (
          <div className="space-y-3">
            {signals.map((sig, idx) => (
              <div key={idx} className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between text-xs mb-0.5">
                  <span className={`font-bold ${sig.status === 'active' ? 'text-emerald-600' : 'text-slate-800'}`}>
                    {sig.title}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 font-medium">{sig.time}</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {sig.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
