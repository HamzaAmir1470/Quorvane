// Port of risk/manager.py and risk/sizing.py (paper mode: no exchange lot sizes or liquidation checks).
export function updateRisk(s, equity, today = new Date().toISOString().slice(0, 10)) {
  const c = s.settings;
  if (s.day !== today) { s.day = today; s.dayStart = equity; if (s.scope === 'DAILY') s.kill = s.scope = ''; }
  s.peak = Math.max(s.peak, equity);
  const daily = s.dayStart ? (equity - s.dayStart) / s.dayStart * 100 : 0, dd = s.peak ? (s.peak - equity) / s.peak * 100 : 0;
  if (dd >= c.max_drawdown && s.scope !== 'DRAWDOWN') Object.assign(s, { scope: 'DRAWDOWN', kill: `drawdown ${dd.toFixed(2)}% >= ${c.max_drawdown}%`, auto: false });
  else if (daily <= -c.max_daily_loss && !s.kill) Object.assign(s, { scope: 'DAILY', kill: `daily loss ${daily.toFixed(2)}% <= -${c.max_daily_loss}%`, auto: false });
}
export const resetBaseline = (s, equity) => Object.assign(s, { peak: equity, dayStart: equity, kill: '', scope: '' });
// Hard server-side ceiling on leverage, whatever a user saves in Settings (env MAX_LEVERAGE, default 10).
export const maxLeverage = () => Math.max(1, Math.min(50, Math.floor(+process.env.MAX_LEVERAGE || 10)));
// Fixed-fraction sizing: the loss at the stop, including the entry and exit fees, is riskPct of equity.
export function positionSize({ equity, riskPct, entry, stop, leverage, available, fee = 0.0005 }) {
  const dist = Math.abs(entry - stop), lev = Math.min(leverage, maxLeverage());
  if (!(equity > 0 && entry > 0 && dist > 0 && riskPct > 0)) return 0;
  const max = Math.min(equity * lev * 0.95, Math.max(available, 0) * lev * 0.9);
  const qty = Math.min(equity * riskPct / 100 / (dist + 2 * fee * entry), max / entry);
  return qty * entry < 5 ? 0 : qty;
}
// The stop must sit well inside the liquidation price (isolated-margin estimate): at most half the distance.
export function liquidationSafe({ entry, stop, leverage, mmr = 0.005 }) {
  const lev = Math.min(leverage, maxLeverage()), liq = 1 / lev - mmr;
  return liq > 0 && Math.abs(entry - stop) / entry <= 0.5 * liq;
}
export function rejection(s, { symbol, equity, available, newRisk, entry, stop }) {
  const c = s.settings;
  if (c.manage_only) return 'manage-only mode is on';
  if (s.kill) return `kill switch active: ${s.kill}`;
  if (s.positions.some(p => p.symbol === symbol)) return 'position already open (no averaging down)';
  if (s.positions.length >= c.max_positions) return 'max open positions reached';
  if (available <= 0) return 'no available balance';
  if (entry && stop && !liquidationSafe({ entry, stop, leverage: c.leverage })) return 'stop is too close to the liquidation price for this leverage';
  const open = s.positions.reduce((a, p) => a + p.risk, 0);
  return (open + newRisk) / equity * 100 > c.max_total_risk ? 'total open risk limit' : '';
}
