export interface User {
  id: string;
  username: string;
  email: string;
  clientCode: string;
  accountTier: string;
  angelConnected: boolean;
}

export interface TickerData {
  spot: number;
  change: number;
  points: number;
}

export interface KPIOverview {
  capitalAllocation: {
    totalCapital: number;
    roiPct: number;
    baseCapital: number;
    lotAllocation: string;
    availableMargin: number;
    inTradeMargin: number;
  };
  sessionPnl: {
    realizedPnl: number;
    floatingPnl?: number;
    totalLivePnl?: number;
    hasActivePosition?: boolean;
    sessionYieldPct: number;
    grossPnl: number;
    charges: number;
    settlement: string;
    sparkline: number[];
  };
  winRateEfficiency: {
    winRatePct: number;
    profitFactor: number;
    totalTrades: number;
    wins: number;
    losses: number;
    maxDrawdownPct: number;
    drawdownCeilingPct: number;
  };
  greeksAlphaShield: {
    netAdvantage: number;
    delta: number;
    gammaGains: number;
    thetaDecay: number;
    ivSkew: number;
    vegaStatus: string;
  };
}

export interface EquityDataPoint {
  time: string;
  strategy: number;
  nifty: number;
}

export interface ScannerState {
  isHunting: boolean;
  targetInstrument: string;
  bias: string;
  spot: number;
  change: number;
  activeSetup: string;
  tradeNumber: number;
  maxDailyTrades: number;
  remainingRiskBudget: number;
  marginReady: number;
  capitalBuffer: number;
  statusText: string;
}

export interface ActivePosition {
  id: string;
  instrument: string;
  type: string;
  lots: number;
  qty: number;
  pnl: number;
  pnlPct: number;
  entryPrice: number;
  ltp: number;
  target: number;
  stopLoss: number;
  trailingEmaLock: number;
  productType?: 'INTRADAY' | 'CARRYFORWARD';
  autoExitEnabled?: boolean;
  status: string;
}

export interface SessionDayPnl {
  day: number;
  pnl: number;
  isWin: boolean;
  isCurrent?: boolean;
}

export interface StrategyItem {
  name: string;
  winRate: number;
  pnlText: string;
  code: string;
}

export interface SignalItem {
  index: string;
  time: string;
  title: string;
  message: string;
  status: 'active' | 'pending' | 'rejected' | 'info';
}

export interface TradeAuditLog {
  tradeId: string;
  strategy: string;
  position: string;
  strike: string;
  entry: number;
  sl: number;
  target: number;
  status: string;
  netPnl: number;
  rationale: string;
}

export interface RiskConfigState {
  accountEquity: number;
  baseCapital: number;
  peakEquity: number;
  dailyLossLimitPct: number;
  weeklyLossLimitPct: number;
  maxDailyTrades?: number;
  maxDailyLossStreak?: number;
  peakDrawdownThrottlePct: number;
  maxLotsCeiling: number;
  bankniftyCapitalBarrier: number;
  dailyKillSwitchActive: boolean;
  weeklyKillSwitchActive: boolean;
  marketRegime: string;
  paperTradingMode: boolean;
  currentDrawdownPct: number;
  recommendedLots: {
    NIFTY: number;
    BANKNIFTY: number;
    FINNIFTY: number;
  };
  riskTiers: Array<{
    range: string;
    lots: number | string;
    note: string;
  }>;
}

export interface StrategyCatalogItem {
  id: number;
  name: string;
  code: string;
  timeframe: string;
  action: string;
}

