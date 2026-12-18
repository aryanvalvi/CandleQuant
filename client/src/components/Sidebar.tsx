import React from 'react';
import {
  LayoutDashboard,
  Activity,
  Cpu,
  FlaskConical,
  FileText,
  Settings,
  LogOut,
  CheckCircle2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  systemLatency?: string;
  routerStatus?: string;
  realBrokerData?: any;
  apiConnected?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  systemLatency = '0.84ms',
  routerStatus = 'Active',
  realBrokerData,
  apiConnected = true
}) => {
  const { user, logout } = useAuth();
  const clientCode = realBrokerData?.clientCode || user?.clientCode;
  const isAngelConnected = Boolean(clientCode || apiConnected);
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
        <div className="px-5 py-4 border-b border-slate-100 flex items-center space-x-3">
          <img
            src="/CandleQuantLogo.png"
            alt="CandleQuant logo"
            className="w-10 h-10 rounded-lg object-contain bg-slate-950 p-0.5 shrink-0"
          />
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

      {/* Footer System Status + User & Angel One Card */}
      <div className="p-4 border-t border-slate-100 space-y-3 text-[11px] font-medium">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-slate-500">
            <span>System Latency</span>
            <span className="font-mono text-slate-900 font-semibold">{systemLatency}</span>
          </div>
          <div className="flex items-center justify-between text-slate-500">
            <span>Router</span>
            <span className="flex items-center space-x-1.5 text-emerald-600 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>{routerStatus}</span>
            </span>
          </div>
        </div>

        {/* User + Angel One Connection + Logout */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
              {user?.username?.charAt(0).toUpperCase() || 'A'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {user?.username || clientCode || 'Trader'}
              </div>
              <div className="flex items-center space-x-1 text-[10px] font-semibold truncate">
                <CheckCircle2 className={`w-3 h-3 shrink-0 ${isAngelConnected ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span className={isAngelConnected ? 'text-emerald-700 truncate' : 'text-slate-500 truncate'}>
                  {isAngelConnected ? `Angel One (${clientCode || 'Connected'})` : 'Angel One Offline'}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={logout}
            title="Logout"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
