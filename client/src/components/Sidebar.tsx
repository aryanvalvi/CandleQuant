import React from 'react';
import { 
  LayoutDashboard, 
  Activity, 
  Cpu, 
  FlaskConical,
  FileText, 
  Settings 
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  systemLatency?: string;
  routerStatus?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  systemLatency = '0.84ms',
  routerStatus = 'Active'
}) => {
  const navItems = [
    { id: 'overview', label: 'Terminal Overview', icon: LayoutDashboard },
    { id: 'advance-paper', label: 'Advance Paper Trading', icon: FlaskConical, badge: 'PRO' },
    { id: 'strategy-builder', label: 'Strategy Builder', icon: Cpu, badge: 'NEW' },
    { id: 'greeks-risk', label: 'Greeks & Risk', icon: Activity },
    { id: 'strategy-matrix', label: 'Strategy Matrix', icon: Cpu, badge: '14' },
    { id: 'backtests', label: 'Backtests & Audit', icon: FileText },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="w-64 min-w-[16rem] bg-white border-r border-slate-200 flex flex-col justify-between h-screen sticky top-0 select-none z-20">
      <div>
        {/* Brand Header */}
        <div className="p-6 border-b border-slate-100 flex items-center space-x-3">
          <div className="flex items-center space-x-1">
            <span className="w-2.5 h-6 bg-slate-900 rounded-xs"></span>
            <span className="w-2.5 h-4 bg-emerald-500 rounded-xs"></span>
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 tracking-tight leading-none">
              CandleQuant
            </div>
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mt-1">
              Terminal 4.2
            </div>
          </div>
        </div>

        {/* Platform Section */}
        <div className="px-4 py-5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">
            Platform
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-slate-100/80 text-slate-900 font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-slate-900' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="text-[11px] font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer System Status */}
      <div className="p-4 border-t border-slate-100 space-y-2 text-[11px] font-medium">
        <div className="flex items-center justify-between text-slate-500">
          <span>System Latency</span>
          <span className="font-mono text-slate-900 font-semibold">{systemLatency}</span>
        </div>
        <div className="flex items-center justify-between text-slate-500">
          <span>Router</span>
          <span className="flex items-center space-x-1.5 text-emerald-600 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>● {routerStatus}</span>
          </span>
        </div>
      </div>
    </aside>
  );
};
