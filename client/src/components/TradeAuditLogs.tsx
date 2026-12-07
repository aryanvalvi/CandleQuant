import React, { useState, useEffect, useRef } from 'react';
import type { TradeAuditLog } from '../types';
import { Search, ChevronDown, CheckCircle2, TrendingUp, TrendingDown } from 'lucide-react';

const LiveLogPnl: React.FC<{ value: number }> = ({ value }) => {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevVal = useRef(value);

  useEffect(() => {
    if (value > prevVal.current) {
      setFlash('up');
      const timer = setTimeout(() => setFlash(null), 600);
      return () => clearTimeout(timer);
    } else if (value < prevVal.current) {
      setFlash('down');
      const timer = setTimeout(() => setFlash(null), 600);
      return () => clearTimeout(timer);
    }
    prevVal.current = value;
  }, [value]);

  const isProfit = value >= 0;

  return (
    <span
      className={`font-mono font-extrabold px-1.5 py-0.5 rounded transition-colors duration-200 inline-flex items-center space-x-1 ${
        flash === 'up'
          ? 'bg-emerald-100 text-emerald-800'
          : flash === 'down'
          ? 'bg-rose-100 text-rose-800'
          : isProfit
          ? 'text-emerald-600 bg-emerald-50/60'
          : 'text-rose-600 bg-rose-50/60'
      }`}
    >
      <span>{isProfit ? '+' : ''}₹{value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
      {flash === 'up' && <TrendingUp className="w-3 h-3 text-emerald-600 inline" />}
      {flash === 'down' && <TrendingDown className="w-3 h-3 text-rose-600 inline" />}
    </span>
  );
};

interface TradeAuditLogsProps {
  logs?: TradeAuditLog[];
}

export const TradeAuditLogs: React.FC<TradeAuditLogsProps> = ({
  logs = []
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStrategy, setSelectedStrategy] = useState('ALL');
  const [activeAudit, setActiveAudit] = useState<TradeAuditLog | null>(null);

  const filteredLogs = logs.filter((log) => {
    const matchesSearch = log.tradeId.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          log.strike.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStrat = selectedStrategy === 'ALL' || log.strategy === selectedStrategy;
    return matchesSearch && matchesStrat;
  });

  const uniqueStrategies = Array.from(new Set(logs.map(l => l.strategy))).filter(Boolean);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Trade Audit Logs</h3>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Execution timestamps with mathematical entry-exit rationale.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {/* Search box */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
              <Search className="w-3.5 h-3.5" />
            </div>
            <input
              type="text"
              placeholder="Filter trade ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 w-40 text-slate-800"
            />
          </div>

          {/* Strategy filter dropdown */}
          <div className="relative">
            <select
              value={selectedStrategy}
              onChange={(e) => setSelectedStrategy(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Strategies</option>
              {uniqueStrategies.map(strat => (
                <option key={strat} value={strat}>{strat}</option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-2.5 pointer-events-none text-slate-400" />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 text-[10px] font-bold uppercase tracking-wider">
              <th className="pb-3 font-semibold">Trade ID</th>
              <th className="pb-3 font-semibold">Strategy</th>
              <th className="pb-3 font-semibold">Position</th>
              <th className="pb-3 font-semibold">Strike</th>
              <th className="pb-3 font-semibold">Entry / SL</th>
              <th className="pb-3 font-semibold">Target</th>
              <th className="pb-3 font-semibold">Status</th>
              <th className="pb-3 font-semibold">Net P&L</th>
              <th className="pb-3 font-semibold text-right">Rationale</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-6 text-center text-slate-400">
                  No trades found matching criteria.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => {
                const isProfit = log.netPnl >= 0;
                const isOpen = log.status === 'Open (Live)';

                return (
                  <tr
                    key={log.tradeId}
                    className={
                      isOpen
                        ? 'bg-emerald-50/40 hover:bg-emerald-50/70 border-l-2 border-emerald-500 transition-colors'
                        : 'hover:bg-slate-50/60 transition-colors'
                    }
                  >
                    <td className="py-3 font-mono font-bold text-slate-900">
                      <span className="flex items-center space-x-1.5">
                        {isOpen && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>}
                        <span>{log.tradeId}</span>
                      </span>
                    </td>
                    <td className="py-3 font-semibold text-slate-800">{log.strategy}</td>
                    <td className="py-3">
                      <span
                        className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                          log.position.includes('CE')
                            ? 'text-emerald-700 bg-emerald-50 border border-emerald-200/50'
                            : 'text-amber-700 bg-amber-50 border border-amber-200/50'
                        }`}
                      >
                        {log.position}
                      </span>
                    </td>
                    <td className="py-3 font-mono font-medium">{log.strike}</td>
                    <td className="py-3 font-mono text-slate-600">
                      ₹{log.entry.toFixed(2)} / <span className="text-red-500">₹{log.sl.toFixed(2)}</span>
                    </td>
                    <td className="py-3 font-mono text-slate-800 font-medium">₹{log.target.toFixed(2)}</td>
                    <td className="py-3">
                      {isOpen ? (
                        <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>Live Floating</span>
                        </span>
                      ) : (
                        <span
                          className={`text-[11px] font-medium ${
                            log.status === 'Target Hit'
                              ? 'text-slate-800 font-semibold'
                              : log.status === 'SL Hit'
                              ? 'text-red-500 font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          {log.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3">
                      {isOpen ? (
                        <LiveLogPnl value={log.netPnl} />
                      ) : (
                        <span className={`font-mono font-bold ${isProfit ? 'text-emerald-600' : 'text-red-500'}`}>
                          {isProfit ? '+' : ''}₹{log.netPnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => setActiveAudit(log)}
                        className="text-xs text-slate-400 hover:text-slate-900 hover:underline cursor-pointer font-medium"
                      >
                        Audit
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Pagination */}
      <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-100 text-[11px] text-slate-400 font-medium">
        <span>Showing {filteredLogs.length} of {logs.length} trades</span>
        <div className="flex items-center space-x-2">
          <button className="text-slate-400 hover:text-slate-700 cursor-pointer">Prev</button>
          <span className="font-bold text-slate-900 px-2 py-0.5 bg-slate-100 rounded">1</span>
          <button className="text-slate-600 hover:text-slate-900 font-semibold cursor-pointer">Next</button>
        </div>
      </div>

      {/* Rationale Modal */}
      {activeAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-white rounded-xl shadow-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <h4 className="font-bold text-slate-900 text-sm">
                  Audit Trade {activeAudit.tradeId} ({activeAudit.strategy})
                </h4>
              </div>
              <button
                onClick={() => setActiveAudit(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer font-bold text-sm"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-600">
              <p><strong>Instrument:</strong> {activeAudit.strike} ({activeAudit.position})</p>
              <p><strong>Execution Details:</strong> Entry @ ₹{activeAudit.entry} | SL @ ₹{activeAudit.sl} | Target @ ₹{activeAudit.target}</p>
              <p><strong>Result:</strong> {activeAudit.status} ({activeAudit.netPnl >= 0 ? '+' : ''}₹{activeAudit.netPnl})</p>
              <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Algorithmic Rationale</div>
                <div className="text-slate-800">{activeAudit.rationale}</div>
              </div>
            </div>
            <div className="mt-4 text-right">
              <button
                onClick={() => setActiveAudit(null)}
                className="px-4 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
