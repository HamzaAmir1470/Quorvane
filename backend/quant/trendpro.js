// Trend Pro: trade with the 4-hour trend, enter on the 1-hour chart, cut losers at a fixed stop and let winners run.
// The same functions run in the live engine (on the latest closed candles) and in the backtest (at every hour),
// so a backtested trade and a live trade follow identical rules.
//
// Rules, fixed in advance (not fitted to the data):
//   Regime (4h): close and EMA50 on the same side of EMA200, ADX(14) >= 20. No trade against it.
//   Shock filter (1h): no entry while ATR is above 3x its 200-hour median (news spikes, cascades).
//   Trigger (1h close), either:
//     Pullback: price dipped into the EMA20 zone in the last 6 hours, then closed back beyond EMA20 and the prior
//               candle's high (low for shorts), with RSI 45-70 (30-55 for shorts) and above/below EMA50.
//     Breakout: close beyond the 48-hour range on volume at least 1.2x the 20-hour average, not over-extended.
//   Crowding: no long when funding is above +0.05% per 8h, no short below -0.05%.
//   Bitcoin: an altcoin long needs Bitcoin's 4h regime not down, a short needs it not up.
//   Stop: below the 10-hour swing low (or 1.5 ATR), kept between 1 and 3 ATR from entry.
//   Exits: half at 1.5R and the stop goes to break-even, the rest trails 3 ATR behind the best price,
//          a far 5R target is held on the exchange, and a trade that has not reached 1.5R after 72 hours is closed.
import { ema, atr, rsi, adx, donchian, sma, rollingMedian } from './indicators.js';

export const DEFAULTS = Object.freeze({ adxMin: 20, pullbackBars: 6, breakoutBars: 48, volMult: 1.2, trail: 3, tp1R: 1.5, tp2R: 5, maxHoldH: 72, fundingMax: 0.0005, shock: 3, stopMin: 1, stopMax: 3 });
const col = (bars, k) => Float64Array.from(bars, b => b[k]);

// Indicator series for one symbol. h1 and h4 are closed candles {t, o, h, l, c, v, end}, oldest first.
export function prepare(h1, h4) {
  const H = col(h1, 'h'), L = col(h1, 'l'), C = col(h1, 'c'), V = col(h1, 'v');
  const a1 = atr(H, L, C), pct = a1.map((x, i) => x / C[i]);
  return {
    end1: col(h1, 'end'),
    H, L, C, O: col(h1, 'o'), V, atr: a1, atrMed: rollingMedian(pct, 200), atrPct: pct,
    e20: ema(C, 20), e50: ema(C, 50), rsi: rsi(C), vAvg: sma(V, 20), ...prepare4h(h4),
  };
}
// 4h trend series only (used for Bitcoin's regime filter).
export function prepare4h(h4) {
  const H4 = col(h4, 'h'), L4 = col(h4, 'l'), C4 = col(h4, 'c');
  return { end4: col(h4, 'end'), C4, e50_4: ema(C4, 50), e200_4: ema(C4, 200), adx4: adx(H4, L4, C4) };
}

// Index of the last 4h candle closed at or before time t (binary search).
export function lastClosed(ends, t) {
  let lo = 0, hi = ends.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ends[m] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

// 1 = up, -1 = down, 0 = no clear trend, at 4h index j.
export function regimeAt(f, j, p = DEFAULTS) {
  if (j < 210) return 0;
  const c = f.C4[j], a = f.e50_4[j], b = f.e200_4[j], strong = f.adx4[j] >= p.adxMin;
  if (strong && c > b && a > b) return 1;
  if (strong && c < b && a < b) return -1;
  return 0;
}

// Decision at the close of 1h candle i. opts: { funding: latest rate, btc: Bitcoin's regime (or null for BTC itself) }.
export function decide(f, i, opts = {}, p = DEFAULTS) {
  const flat = note => ({ direction: 'FLAT', note });
  if (i < 260) return flat('Not enough 1h history');
  const j = lastClosed(f.end4, f.end1[i]), reg = regimeAt(f, j, p);
  if (!reg) return flat('No 4h trend (ADX below 20 or EMAs mixed)');
  if (f.atrPct[i] > p.shock * f.atrMed[i]) return flat('Volatility shock: no entries');
  const dir = reg, long = dir > 0, c = f.C[i], a = f.atr[i];
  if (opts.btc != null && opts.btc === -dir) return flat(`Bitcoin trend is ${long ? 'down' : 'up'}`);
  const funding = opts.funding ?? 0;
  if (long ? funding > p.fundingMax : funding < -p.fundingMax) return flat('Funding shows a crowded trade');
  if (long ? c < f.e50[i] : c > f.e50[i]) return flat('Price is on the wrong side of the 1h EMA50');

  let setup = null;
  // Pullback into the EMA20 zone, then a close that resumes the trend.
  let touched = false;
  for (let k = i - p.pullbackBars; k < i; k++) if (long ? f.L[k] <= f.e20[k] + 0.25 * f.atr[k] : f.H[k] >= f.e20[k] - 0.25 * f.atr[k]) touched = true;
  const resumes = long ? c > f.e20[i] && c > f.H[i - 1] : c < f.e20[i] && c < f.L[i - 1];
  const r = f.rsi[i], rsiOk = long ? r >= 45 && r <= 70 : r >= 30 && r <= 55, ext = Math.abs(c - f.e20[i]) / a;
  if (touched && resumes && rsiOk && ext <= 2) setup = { name: 'TP_PULLBACK', label: 'Trend pullback resume' };
  // Range breakout with volume, in the trend's direction.
  if (!setup) {
    let hi = -Infinity, lo = Infinity;
    for (let k = i - p.breakoutBars; k < i; k++) { if (f.H[k] > hi) hi = f.H[k]; if (f.L[k] < lo) lo = f.L[k]; }
    const broke = long ? c > hi : c < lo, vol = f.V[i] >= p.volMult * f.vAvg[i - 1];
    if (broke && vol && ext <= 3) setup = { name: 'TP_BREAKOUT', label: `${p.breakoutBars}h range ${long ? 'breakout' : 'breakdown'}` };
  }
  if (!setup) return flat(`${long ? 'Up' : 'Down'}trend on 4h, waiting for a pullback or breakout on 1h`);

  // Stop beyond the recent swing, clamped to 1-3 ATR so it is neither noise-tight nor too far.
  let swing = long ? Infinity : -Infinity;
  for (let k = i - 10; k <= i; k++) swing = long ? Math.min(swing, f.L[k]) : Math.max(swing, f.H[k]);
  let dist = long ? c - swing + 0.2 * a : swing - c + 0.2 * a;
  dist = Math.min(p.stopMax * a, Math.max(p.stopMin * a, Number.isFinite(dist) ? dist : 1.5 * a));
  const stop = c - dir * dist;
  const confidence = Math.min(0.95, 0.8 + (f.adx4[j] >= 30 ? 0.04 : 0) + (opts.btc === dir ? 0.04 : 0) + (f.V[i] >= 1.5 * f.vAvg[i - 1] ? 0.03 : 0));
  return {
    direction: long ? 'LONG' : 'SHORT', confidence, regime: long ? 'TRENDING_UP' : 'TRENDING_DOWN', tf: '1h',
    entry: c, stop, tp1: c + dir * p.tp1R * dist, tp2: c + dir * p.tp2R * dist, atr: a,
    exits: { trail: p.trail, breakeven: true, maxHoldMs: p.maxHoldH * 36e5 },
    setup: { ...setup, text: `${setup.label} on the 1h chart, with the 4h trend` },
    note: `4h ADX ${f.adx4[j].toFixed(0)}, stop ${(dist / a).toFixed(1)} ATR`,
  };
}

// Live use: evaluate the newest closed 1h candle. btcH4: Bitcoin 4h candles (omit for BTC itself).
export function evaluateTrendPro(h1, h4, { funding = 0, btcH4 } = {}, p = DEFAULTS) {
  if (h1.length < 261 || h4.length < 211) return { direction: 'FLAT', note: 'Not enough candles' };
  const f = prepare(h1, h4);
  let btc = null;
  if (btcH4) btc = btcH4.length > 210 ? regimeAt(prepare4h(btcH4), btcH4.length - 1, p) : 0;
  return decide(f, h1.length - 1, { funding, btc }, p);
}

// Trend Swing: the slower version, decided on 4h closes. Fewer, larger trades, so fees and slippage are a much
// smaller share of each trade's risk. Standard trend-following settings, fixed in advance:
//   Regime: the same 4h EMA50/EMA200 + ADX 20 filter. Entry: a 4h close beyond the prior 30 candles (5 days).
//   Same funding, shock and Bitcoin filters. Stop 2.5 ATR(4h). The stop trails 3 ATR(4h) behind the best price from
//   the first candle. Half the position closes at 3R (take profit 1) and the stop moves to break-even; the rest closes
//   at 6R (take profit 2) or on the trailing stop. Chosen over the earlier "no TP1, 8R backstop" exit in Jan 2027: it
//   made slightly less in the backtest (+9.0% against +11.0%) but gives real, reachable targets on every trade.
export const SWING = Object.freeze({ adxMin: 20, breakout: 30, stopAtr: 2.5, trail: 3, tp1R: 3, tp2R: 6, fundingMax: 0.0005, shock: 3 });
// Take-profit levels as multiples of the risk (R = entry to stop). A short's target can never reach zero: a target
// that would need a fall of more than MAX_FALL is pulled in to that fall, and the first target always comes before the second.
export const MAX_FALL = 0.6;
export function targets(entry, dir, dist, tp1R, tp2R) {
  const floor = entry * (1 - MAX_FALL), at = r => (r ? (dir > 0 ? entry + r * dist : Math.max(floor, entry - r * dist)) : null);
  let tp1 = at(tp1R), tp2 = at(tp2R);
  if (tp1 != null && tp2 != null && (dir > 0 ? tp2 <= tp1 : tp2 >= tp1)) tp2 = dir > 0 ? tp1 + 0.5 * dist : Math.max(floor * 0.999, tp1 - 0.5 * dist);
  return { tp1, tp2 };
}
export function prepareSwing(h4) {
  const H = col(h4, 'h'), L = col(h4, 'l'), C = col(h4, 'c'), a = atr(H, L, C), pct = a.map((x, i) => x / C[i]);
  return { ...prepare4h(h4), H4: H, L4: L, atr4: a, atrPct4: pct, atrMed4: rollingMedian(pct, 120) };
}
export function decideSwing(f, j, opts = {}, p = SWING) {
  const flat = note => ({ direction: 'FLAT', note });
  if (j < 210) return flat('Not enough 4h history');
  const reg = regimeAt(f, j, p);
  if (!reg) return flat('No 4h trend (ADX below 20 or EMAs mixed)');
  if (f.atrPct4[j] > p.shock * f.atrMed4[j]) return flat('Volatility shock: no entries');
  const dir = reg, long = dir > 0, c = f.C4[j], a = f.atr4[j];
  if (opts.btc != null && opts.btc === -dir) return flat(`Bitcoin trend is ${long ? 'down' : 'up'}`);
  const funding = opts.funding ?? 0;
  if (long ? funding > p.fundingMax : funding < -p.fundingMax) return flat('Funding shows a crowded trade');
  let hi = -Infinity, lo = Infinity;
  for (let k = j - p.breakout; k < j; k++) { if (f.H4[k] > hi) hi = f.H4[k]; if (f.L4[k] < lo) lo = f.L4[k]; }
  if (!(long ? c > hi : c < lo)) return flat(`${long ? 'Up' : 'Down'}trend on 4h, waiting for a 5-day ${long ? 'high' : 'low'} to break`);
  const dist = p.stopAtr * a, stop = c - dir * dist, t = targets(c, dir, dist, p.tp1R, p.tp2R);
  return {
    direction: long ? 'LONG' : 'SHORT', confidence: Math.min(0.95, 0.82 + (f.adx4[j] >= 30 ? 0.05 : 0) + (opts.btc === dir ? 0.04 : 0)), regime: long ? 'TRENDING_UP' : 'TRENDING_DOWN', tf: '4h',
    entry: c, stop, tp1: t.tp1, tp2: t.tp2, atr: a, exits: { trail: p.trail, trailFromStart: true, ...(t.tp1 && { breakeven: true }) },
    setup: { name: 'SWING_BREAKOUT', label: `5-day ${long ? 'breakout' : 'breakdown'}`, text: `4h close beyond the 5-day range, with the 4h trend` },
    note: `4h ADX ${f.adx4[j].toFixed(0)}, stop ${p.stopAtr} ATR(4h)`,
  };
}
export function evaluateSwing(h4, { funding = 0, btcH4 } = {}, p = SWING) {
  if (h4.length < 211) return { direction: 'FLAT', note: 'Not enough candles' };
  const btc = btcH4 ? (btcH4.length > 210 ? regimeAt(prepare4h(btcH4), btcH4.length - 1, p) : 0) : null;
  return decideSwing(prepareSwing(h4), h4.length - 1, { funding, btc }, p);
}
