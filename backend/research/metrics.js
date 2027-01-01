// Performance figures from a simulation: trade stats in R and USDT, and portfolio stats from the hourly equity curve.
import { deflated } from '../algos.js';
const DAY = 864e5;
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const round = (x, d = 2) => x == null || !Number.isFinite(x) ? null : +x.toFixed(d);

// Daily returns from an hourly equity curve [[t, equity], ...].
export function dailyReturns(curve, startEquity) {
  const out = []; let prev = startEquity, day = null, lastEq = startEquity;
  for (const [t, eq] of curve) {
    const d = Math.floor((t - 1) / DAY);
    if (day !== null && d !== day) { out.push({ day, r: lastEq / prev - 1 }); prev = lastEq; }
    day = d; lastEq = eq;
  }
  if (day !== null) out.push({ day, r: lastEq / prev - 1 });
  return out;
}
export function drawdown(curve, start) {
  let peak = start, max = 0, longest = 0, since = null;
  for (const [t, eq] of curve) {
    if (eq >= peak) { peak = eq; if (since != null) longest = Math.max(longest, t - since); since = null; }
    else { since ??= t; max = Math.max(max, (peak - eq) / peak); }
  }
  if (since != null && curve.length) longest = Math.max(longest, curve.at(-1)[0] - since);
  return { maxDrawdownPct: max * 100, longestDrawdownDays: longest / DAY };
}
export function tradeStats(trades) {
  const wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl <= 0);
  const gp = wins.reduce((s, t) => s + t.pnl, 0), gl = -losses.reduce((s, t) => s + t.pnl, 0);
  let streak = 0, worst = 0;
  for (const t of trades) { streak = t.pnl <= 0 ? streak + 1 : 0; worst = Math.max(worst, streak); }
  return {
    trades: trades.length, winRatePct: round(trades.length ? 100 * wins.length / trades.length : null, 1),
    profitFactor: round(gl ? gp / gl : gp ? Infinity : null), avgR: round(mean(trades.map(t => t.r)), 3), totalR: round(trades.reduce((s, t) => s + t.r, 0), 1),
    avgWinR: round(mean(wins.map(t => t.r)), 2), avgLossR: round(mean(losses.map(t => t.r)), 2), worstLosingStreak: worst,
    netPnl: round(trades.reduce((s, t) => s + t.pnl, 0)), fees: round(trades.reduce((s, t) => s + t.fees, 0)), funding: round(trades.reduce((s, t) => s + t.funding, 0)),
    avgHoldHours: round(mean(trades.map(t => t.hours)), 1),
  };
}
// Everything for one run, optionally limited to [from, to).
export function report(run, from = run.start, to = run.end) {
  const trades = run.trades.filter(t => t.opened >= from && t.opened < to);
  const curve = run.curve.filter(([t]) => t > from && t <= to);
  const start = run.curve.filter(([t]) => t <= from).at(-1)?.[1] ?? run.startEquity, end = curve.at(-1)?.[1] ?? start;
  const days = Math.max(1, (to - from) / DAY), daily = dailyReturns(curve, start).map(d => d.r);
  const vol = sd(daily), down = Math.sqrt(mean(daily.map(r => Math.min(r, 0) ** 2)));
  const dd = drawdown(curve, start), ret = end / start - 1, cagr = (1 + ret) ** (365 / days) - 1;
  return {
    from: new Date(from).toISOString().slice(0, 10), to: new Date(to).toISOString().slice(0, 10), days: Math.round(days),
    returnPct: round(100 * ret), cagrPct: round(100 * cagr), sharpe: round(vol ? mean(daily) / vol * Math.sqrt(365) : null), sortino: round(down ? mean(daily) / down * Math.sqrt(365) : null),
    maxDrawdownPct: round(dd.maxDrawdownPct), longestDrawdownDays: round(dd.longestDrawdownDays, 0), calmar: round(dd.maxDrawdownPct ? 100 * cagr / dd.maxDrawdownPct : null),
    ...tradeStats(trades), tradesPerMonth: round(trades.length / days * 30.4, 1),
  };
}
export const groupBy = (trades, key) => Object.fromEntries([...new Set(trades.map(key))].sort().map(k => [k, tradeStats(trades.filter(t => key(t) === k))]));
export const monthly = run => {
  const out = {}; let prev = run.startEquity, month = null, lastEq = prev;
  for (const [t, eq] of run.curve) { const m = new Date(t - 1).toISOString().slice(0, 7); if (month && m !== month) { out[month] = round(100 * (lastEq / prev - 1)); prev = lastEq; } month = m; lastEq = eq; }
  if (month) out[month] = round(100 * (lastEq / prev - 1));
  return out;
};
// Shuffle the order of trade returns (as % of equity) to see how deep drawdowns can get with the same trades.
export function monteCarlo(run, n = 2000, seed = 7) {
  let x = seed; const rand = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const rets = run.trades.map(t => t.r * 0.01);   // at 1% risk, R maps to a fraction of equity
  if (rets.length < 20) return null;
  const dds = [];
  for (let k = 0; k < n; k++) {
    const a = [...rets]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    let eq = 1, peak = 1, dd = 0; for (const r of a) { eq *= 1 + r; peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak); }
    dds.push(dd);
  }
  dds.sort((a, b) => a - b);
  return { medianDrawdownPct: round(100 * dds[n >> 1]), p95DrawdownPct: round(100 * dds[Math.floor(n * 0.95)]), p99DrawdownPct: round(100 * dds[Math.floor(n * 0.99)]) };
}
export function deflatedSharpe(run, allDailySharpes) {
  const daily = dailyReturns(run.curve, run.startEquity).map(d => d.r);
  return round(deflated(daily, allDailySharpes), 2);
}
export { dailyReturns as daily };
