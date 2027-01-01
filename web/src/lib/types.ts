export type Mode = "paper" | "demo" | "live";
export type Side = "LONG" | "SHORT";

export interface Account { mode: Mode; source: string; as_of: string; wallet: number; equity: number; available: number; unrealized: number; margin_ratio: number; daily_pnl_pct: number; drawdown_pct: number; kill_switch: boolean; kill_reason: string; open_risk_pct: number; max_positions: number }
export interface Position { symbol: string; side: Side; qty: number; entry: number; mark: number; pnl: number; stop?: number; hard_stop?: number; trailing?: boolean; tp1?: number | null; tp?: number; liq: number; leverage: number; protected: boolean; opened?: string; setup?: string }
export interface Signal { id: number; ts: string; symbol: string; direction: Side; setup: string; timeframe: string; evidence: string; evidence_time: string; confidence: number; entry: number; stop: number; tp1: number; tp2: number; reason: string; action: string; mode: Mode; outcome: string; r: number | null }
export interface WatchRow { symbol: string; price: number; mark?: number; price_at?: string; regime: string; direction: "LONG" | "SHORT" | "FLAT"; setup: string; confidence: number; note: string; rank: number }
export interface HistoryRow { id: number; symbol: string; side: Side; qty: number; entry: number; exit: number; pnl: number; fees: number; r: number | null; reason: string; setup: string; opened: string; closed: string }
export interface Scorecard { resolved: number; wins: number; losses: number; win_rate: number | null; avg_r: number | null; total_r: number; pending: number; by_setup: { setup: string; n: number; win_rate: number; avg_r: number }[]; enough_data: boolean }
export interface EngineState {
  now: string; mode: Mode; strategy?: "trend_swing" | "trend_pro" | "confluence" | "pattern"; manage_only?: boolean; past_signals?: Signal[]; analysis_enabled: boolean; auto_trade_enabled: boolean; risk_pct: number; leverage: number; pairs: number; timeframes: string[];
  max_positions: number; max_total_risk_pct: number; halted: string; kill_switch: boolean; kill_reason: string; keys: { demo: boolean; live: boolean };
  live_enabled_on_server: boolean; venue_ready: boolean; venue_error: string; live_phrase: string; alerts_configured?: boolean; plan?: Plan; billing_enabled?: boolean; signals_used_today?: number; cycle_seconds?: number; account: Account | null; positions: Position[]; signals: Signal[];
  watch: WatchRow[]; scan: { pairs: number; evaluated: number; seconds: number | null; fetched: number; errors: number }; scorecard: Scorecard;
  history: { rows: HistoryRow[]; count: number; net_pnl: number; win_rate: number | null; fees: number }; paused: Record<string, string>; paper_equity: number;
  min_notional: number; auto_min_confidence: number; entry_mode: string; btc_bias: number | null;
  events: { ts: string; level: string; msg: string }[]; last_cycle: { at: string | null; seconds: number | null; ok: boolean | null; message: string }; next_cycle_in: number | null;
}
export interface Plan { id: string; name: string; price: number | null; currency: string; interval: string; tagline: string; default: boolean; purchasable: boolean; highlights: string[]; features: { modes: Mode[]; autoTrade: boolean; maxPairs: number; signalsPerDay: number | null; emailAlerts: boolean } }
export interface PayProvider { id: string; label: string; currency?: string; autoRenewPlans?: string[] }
export interface Charge { amount: number; currency: string; rate: number | null }
export interface Payment { _id: string; plan: string; planName: string; provider: string; amount: number; currency: string; status: "pending" | "paid" | "failed" | "review"; mode: string; created: string; paidAt?: string }
export interface Billing { enabled: boolean; plan: Plan; source: string; status: string | null; renews: string | null; trialEnds: string | null; renewal: "auto" | "manual" | null; renewProvider: string | null; autoRenew: boolean; graceDays: number; trialDays: number; pkrPerUsd: number | null; mode: string; plans: Plan[]; providers: PayProvider[]; charges: Record<string, Record<string, Charge>> }
export interface AuditEntry { kind: string; action: string; detail: Record<string, unknown> & { changes?: { field: string; from: unknown; to: unknown }[] }; at: string; mode?: Mode }
export interface SettingField { key: string; label: string; help: string; kind: "number" | "int" | "bool" | "select" | "text"; unit: string; min: number | null; max: number | null; step: number | null; options: { value: string; label: string }[]; advanced: boolean; value: unknown; default: unknown }
export interface SettingGroup { id: string; title: string; description: string; fields: SettingField[] }
export interface SettingsSchema { groups: SettingGroup[] }
export interface Chart { symbol: string; timeframe: string; title: string; t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; lines: { name: string; x1: number; y1: number; x2: number; y2: number }[]; evidence: number | null; levels: { entry: number; stop: number; tp1: number; tp2: number }; long: boolean }

/* Research backtest (backend/research/run.js). */
export interface BtStats { from: string; to: string; days: number; returnPct: number | null; cagrPct: number | null; sharpe: number | null; sortino: number | null; maxDrawdownPct: number | null; longestDrawdownDays: number | null; calmar: number | null; trades: number; winRatePct: number | null; profitFactor: number | null; avgR: number | null; totalR: number | null; avgWinR: number | null; avgLossR: number | null; worstLosingStreak: number; netPnl: number | null; fees: number | null; funding: number | null; avgHoldHours: number | null; tradesPerMonth: number | null }
export interface BtGroup { trades: number; winRatePct: number | null; profitFactor: number | null; avgR: number | null; totalR: number | null; netPnl: number | null }
export interface BtTrade { symbol: string; side: Side; setup: string; opened: number; closed: number; entry: number; exit: number; pnl: number; r: number; reason: string; hours: number; fees: number; funding: number }
export interface BtStrategy { name: string; full: BtStats; inSample: BtStats; outOfSample: BtStats; byYear: Record<string, BtStats>; bySymbol: Record<string, BtGroup>; bySide: Record<string, BtGroup>; bySetup: Record<string, BtGroup>; byExit: Record<string, BtGroup>; monthly: Record<string, number>; monteCarlo: { medianDrawdownPct: number; p95DrawdownPct: number; p99DrawdownPct: number } | null; deflatedSharpe: number | null; curve: [number, number][]; recentTrades: BtTrade[]; skipped: Record<string, number> }
export interface BtWalkForward { name: string; folds: { train: [string, string]; test: [string, string]; picked: string; testReturnPct: number | null; testTrades: number; testMaxDrawdownPct: number | null }[]; returnPct: number; maxDrawdownPct: number; sharpe: number; days: number }
export interface BacktestReport {
  generated: string; symbols: string[]; period: { from: string; to: string; splitAt: string }; assumptions: Record<string, string | number | null>;
  primary: string; main: BtStrategy; strategies: Record<string, BtStrategy>;
  variants: Record<string, { family: string; isDefault: boolean; full: BtStats; outOfSample: BtStats }>; stress: Record<string, BtStats>;
  walkForward: Record<string, BtWalkForward>; benchmark: { name: string; returnPct: number; maxDrawdownPct: number } | null; notes: string[]; variantsTried: number;
}
