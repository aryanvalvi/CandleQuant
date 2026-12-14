const API_BASE = '/api';

export function getAuthToken(): string | null {
  return localStorage.getItem('cq_auth_token');
}

export function setAuthToken(token: string) {
  localStorage.setItem('cq_auth_token', token);
}

export function clearAuthToken() {
  localStorage.removeItem('cq_auth_token');
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Request failed');
  }

  return data;
}

export const api = {
  // Auth
  login: (loginId: string, password: string) =>
    request<{ success: boolean; token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    }),

  register: (payload: { username: string; email: string; password: string; clientCode?: string }) =>
    request<{ success: boolean; token: string; user: any }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    request<{ success: boolean; token: string; user: any }>('/auth/demo-login', {
      method: 'POST',
    }),

  getMe: () => request<{ success: boolean; user: any }>('/auth/me'),

  // Dashboard Overview
  getDashboardOverview: () => request<{ success: boolean; data: any }>('/dashboard/overview'),

  getTickers: () => request<{ success: boolean; tickers: any; activePosition?: any; livePnl?: any }>('/dashboard/tickers'),

  getLiveChart: (symbol: string = 'NIFTY') =>
    request<{
      success: boolean;
      symbol: string;
      todayStr: string;
      currentHM: string;
      quote: any;
      levels: any;
      chartData: {
        candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number; isoTime: string }>;
        ema8: Array<{ time: number; value: number }>;
        ema20: Array<{ time: number; value: number }>;
        levels: {
          pivot: Array<{ time: number; value: number }>;
          tc: Array<{ time: number; value: number }>;
          bc: Array<{ time: number; value: number }>;
          r1: Array<{ time: number; value: number }>;
          r2: Array<{ time: number; value: number }>;
          s1: Array<{ time: number; value: number }>;
          s2: Array<{ time: number; value: number }>;
          pdh: Array<{ time: number; value: number }>;
          pdl: Array<{ time: number; value: number }>;
        };
        markers: Array<{
          time: number;
          position: 'aboveBar' | 'belowBar';
          color: string;
          shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
          text: string;
        }>;
      };
    }>(`/dashboard/live-chart?symbol=${symbol}`),

  emergencyExit: () => request<{ success: boolean; message: string }>('/dashboard/emergency-exit', {
    method: 'POST',
  }),

  adjustStopLoss: (newStopLoss: number, newTarget?: number) =>
    request<{ success: boolean; message: string }>('/dashboard/adjust-sl', {
      method: 'POST',
      body: JSON.stringify({ newStopLoss, newTarget }),
    }),

  updateActiveOrder: (updates: {
    newStopLoss?: number;
    newTarget?: number;
    newTrailingEma?: number;
    newProductType?: 'INTRADAY' | 'CARRYFORWARD';
    autoExitEnabled?: boolean;
  }) =>
    request<{ success: boolean; message: string }>('/dashboard/update-order', {
      method: 'POST',
      body: JSON.stringify(updates),
    }),

  syncBrokerPositions: () =>
    request<{ success: boolean; message: string; synced: number; closed: number }>('/dashboard/sync-positions', {
      method: 'POST',
    }),

  // Risk Management
  getRiskConfig: () => request<{ success: boolean; config: any }>('/risk'),

  updateRiskConfig: (updates: any) =>
    request<{ success: boolean; message: string; config: any }>('/risk/update', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  resetKillSwitch: () =>
    request<{ success: boolean; message: string }>('/risk/reset-killswitch', {
      method: 'POST',
    }),

  // Strategies
  listStrategies: () => request<{ success: boolean; totalStrategies: number; strategies: any[] }>('/strategies/list'),

  getStrategyPerformance: () =>
    request<{ success: boolean; totalStrategies: number; strategies: any[] }>('/strategies/performance'),

  getStrategyConfig: () =>
    request<{ success: boolean; config: any }>('/strategies/config'),

  updateStrategyConfig: (updates: { strategies?: Record<string, boolean>; indices?: Record<string, boolean>; autoTradingEnabled?: boolean }) =>
    request<{ success: boolean; message: string; config: any }>('/strategies/config', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  // Backtest Audit & Visual Backtester
  getAuditSummary: () =>
    request<{ success: boolean; audit: any }>('/backtest/audit-summary'),

  getBacktestStrategies: () =>
    request<{ success: boolean; strategies: Array<{ id: string; name: string; category: string; description: string }> }>('/backtest/strategies'),

  runVisualBacktest: (params: {
    symbol?: string;
    strategyId?: string;
    selectedStrategies?: string[];
    fromDate?: string;
    toDate?: string;
    daysCount?: number;
    initialCapital?: number;
    monthlyDeposit?: number;
    compoundingEnabled?: boolean;
  } | string, legacyStrategyId?: string, legacyDaysCount: number = 30) => {
    let payload: any = {};
    if (typeof params === 'string') {
      payload = { symbol: params, strategyId: legacyStrategyId, daysCount: legacyDaysCount };
    } else {
      payload = params;
    }
    return request<{
      success: boolean;
      symbol: string;
      strategyId: string;
      selectedStrategies?: string[];
      strategyInfo: { id: string; name: string; category: string; description: string };
      strategiesList: Array<{ id: string; name: string; category: string; description: string }>;
      period: string;
      chartData: {
        candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number; isoTime: string }>;
        ema8: Array<{ time: number; value: number }>;
        ema20: Array<{ time: number; value: number }>;
        levels: {
          pivot: Array<{ time: number; value: number }>;
          tc: Array<{ time: number; value: number }>;
          bc: Array<{ time: number; value: number }>;
          r1: Array<{ time: number; value: number }>;
          r2: Array<{ time: number; value: number }>;
          s1: Array<{ time: number; value: number }>;
          s2: Array<{ time: number; value: number }>;
          pdh: Array<{ time: number; value: number }>;
          pdl: Array<{ time: number; value: number }>;
        };
        markers: Array<{
          time: number;
          position: 'aboveBar' | 'belowBar';
          color: string;
          shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
          text: string;
        }>;
      };
      metrics: {
        totalTrades: number;
        wins: number;
        losses: number;
        winRate: number;
        totalPoints: number;
        netPnl: number;
        profitFactor: number;
        maxDrawdown: number;
      };
      strategyLeaderboard?: Array<{
        strategyId: string;
        strategyName: string;
        category: string;
        tradesCount: number;
        wins: number;
        losses: number;
        winRate: number;
        totalPoints: number;
        grossProfit: number;
        grossLoss: number;
        netPnl: number;
        profitFactor: number;
        bestTrade: number;
        worstTrade: number;
        status: string;
      }>;
      compoundingReport?: {
        initialCapital: number;
        totalDeposits: number;
        finalCompoundedBalance: number;
        compoundedNetProfit?: number;
        compoundedRoiPct?: number;
        finalFixedBalance: number;
        fixedNetProfit?: number;
        fixedRoiPct?: number;
        nextCompoundedLots?: number;
        nextCompoundedQuantity?: number;
        compoundingAlpha: number;
        compoundedMultiplier: number;
        fixedMultiplier: number;
        monthlyBreakdown: Array<{
          month: string;
          startCapital?: number;
          depositAdded: number;
          lots: number;
          quantity?: number;
          nextMonthLots?: number;
          nextMonthQuantity?: number;
          tradesCount: number;
          wins: number;
          losses: number;
          winRate: number;
          points: number;
          fixedPnl: number;
          compoundedPnl: number;
          endFixedBalance: number;
          endCompoundedBalance: number;
          monthlyRoiPct: number;
        }>;
      };
      trades: Array<{
        tradeId: string;
        strategyId: string;
        strategyName: string;
        symbol: string;
        date: string;
        entryTime: string;
        entryUnix: number;
        type: 'BUY_CE' | 'BUY_PE';
        entryPrice: number;
        stopLoss: number;
        target: number;
        riskReward: number;
        exitTime: string;
        exitUnix: number;
        exitPrice: number;
        exitReason: string;
        points: number;
        pnl: number;
        status: 'WIN' | 'LOSS';
        reasons: string[];
      }>;
    }>('/backtest/run-visual', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Real Broker & Execution Mode
  getRealBrokerAccount: () =>
    request<{ success: boolean; data: any }>('/dashboard/real-account'),

  setExecutionMode: (mode: 'paper' | 'live', armed?: boolean) =>
    request<{ success: boolean; message: string; config: any }>('/dashboard/execution-mode', {
      method: 'PUT',
      body: JSON.stringify({ mode, armed }),
    }),

  // Multi-User Broker OAuth (Angel One)
  getBrokerStatus: () =>
    request<{ success: boolean; connected: boolean; expired: boolean; clientCode?: string; accountName?: string; tokenDate?: string }>('/broker/status'),

  connectAngelOne: () =>
    request<{ success: boolean; url: string }>('/broker/angel/connect'),

  disconnectAngelOne: () =>
    request<{ success: boolean; message: string }>('/broker/disconnect', { method: 'POST' }),

  // Custom Strategy Builder & Chart Simulator
  getCustomStrategies: () =>
    request<{ success: boolean; strategies: any[] }>('/custom-strategies'),

  saveCustomStrategy: (name: string, definition: any) =>
    request<{ success: boolean; strategy: any }>('/custom-strategies', {
      method: 'POST',
      body: JSON.stringify({ name, definition }),
    }),

  toggleCustomStrategy: (id: string, enabled: boolean) =>
    request<{ success: boolean; strategy: any }>(`/custom-strategies/${id}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),

  deleteCustomStrategy: (id: string) =>
    request<{ success: boolean }>(`/custom-strategies/${id}`, {
      method: 'DELETE',
    }),

  simulateCustomStrategy: (payload: { name: string; definition: any; index: string }) =>
    request<{
      success: boolean;
      symbol: string;
      dataSource: string;
      summary: any;
      trades: any[];
      chartData: { candles: any[]; markers: any[]; levels: Record<string, number>; ema8: any[]; ema20: any[] };
    }>('/custom-strategies/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

