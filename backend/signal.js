import { myStrategy, structure } from './strategy.js';
// Port of the confluence rules in signal_engine.py and regime.py (z-scores match indicators.py).
import { detectPatterns } from './patterns.js';
import { detectSetup, ema, ewm, rsi, tr } from './setups.js';
export const TIMEFRAMES = ['5m', '15m', '1h', '4h'];
const WEIGHTS = [0.1, 0.2, 0.3, 0.4], W = 1 / 14;
const clip = (x, a, b) => Math.max(a, Math.min(b, x));
const atrSeries = k => ewm(tr(k), W);
function adx(k) {
  const a = atrSeries(k);
  const dm = sign => ewm(k.map((x, i) => { if (!i) return 0; const up = x.h - k[i - 1].h, down = k[i - 1].l - x.l, [m, o] = sign > 0 ? [up, down] : [down, up]; return m > o && m > 0 ? m : 0; }), W);
  const p = dm(1), m = dm(-1);
  return ewm(p.map((v, i) => { const s = v + m[i]; return s ? 100 * Math.abs(v - m[i]) / s : 0; }).slice(13), W).at(-1);
}
function view(k) {
  const c = k.map(x => x.c), close = c.at(-1), e20 = ema(c, 20).at(-1), e50 = ema(c, 50).at(-1), atr = atrSeries(k).at(-1), r = rsi(c), a = adx(k);
  // EMA is causal, so the 26-period EMA of each prefix is the full series at that index (same values, O(n) not O(n^2)).
  const e26 = ema(c, 26), line = ema(c, 12).map((v, i) => v - e26[i]).slice(25);
  const hist = line.at(-1) - ema(line, 9).at(-1);
  let raw = 0.45 * ((e20 > e50 ? 0.5 : -0.5) + (close > ema(c, 200).at(-1) ? 0.5 : -0.5)) + 0.3 * clip(hist / (atr + 1e-12), -1, 1) + 0.25 * clip((r - 50) / 25, -1, 1);
  if (r > 75) raw -= 0.2; else if (r < 25) raw += 0.2;
  const v = k.slice(-50).map(x => x.v), mean = v.reduce((s, x) => s + x, 0) / 50, sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / 50);
  return { score: raw * clip(a / 30, 0.3, 1), adx: a, atr, rsi: r, e20, e50, close, volZ: sd ? (v.at(-1) - mean) / sd : 0, ext: Math.abs(close - e20) / (atr + 1e-12) };
}
export const trendScore = k => view(k).score;
function levels(k) {
  const t = k.slice(-150), out = { lo: [], hi: [] };
  for (let i = 3; i < t.length - 3; i++) {
    const w = t.slice(i - 3, i + 4);
    if (t[i].h === Math.max(...w.map(x => x.h))) out.hi.push(t[i].h);
    if (t[i].l === Math.min(...w.map(x => x.l))) out.lo.push(t[i].l);
  }
  const dedupe = a => a.sort((x, y) => x - y).reduce((o, v) => (!o.length || Math.abs(v - o.at(-1)) / v > 0.003 ? o.push(v) : 0, o), []);
  return { lo: dedupe(out.lo), hi: dedupe(out.hi) };
}
// frames: closed candles for each entry of TIMEFRAMES, in order.
const zLast = a => {
  if (a.length < 8) return 0;
  const m = a.reduce((s, x) => s + x, 0) / a.length, sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
  return sd ? (a.at(-1) - m) / sd : 0;
};
export function evaluate(frames, mark, minConfidence = 0.55, { funding = [], openInterest = [], fundingRate = 0, allowed = ['5m', '15m', '1h'], m30, strategyOnly = false } = {}) {
  let regime = 'RANGING';
  const flat = note => ({ direction: 'FLAT', confidence: 0, regime, note });
  if (frames.some(k => k.length < 210)) return flat('Not enough candles');
  const views = frames.map(view), h = views[2];
  const atrs = atrSeries(frames[2]).slice(-100).sort((a, b) => a - b), median = (atrs[49] + atrs[50]) / 2;
  if (median > 0 && h.atr > 2.5 * median) { regime = 'HIGH_VOL_NEWS_SHOCK'; return flat('Volatility shock: no entries'); }
  if (h.adx >= 25 && h.e20 > h.e50 && h.close > h.e50) regime = 'TRENDING_UP';
  else if (h.adx >= 25 && h.e20 < h.e50 && h.close < h.e50) regime = 'TRENDING_DOWN';
  // Settings decide where an entry may trigger. Scoring always uses 5m, 15m, 1h and 4h.
  const byTf = { '5m': frames[0], '15m': frames[1], '30m': m30, '1h': frames[2], '4h': frames[3] };
  const chosen = Object.keys(byTf).filter(t => allowed.includes(t) && byTf[t]?.length >= 210);
  const short = chosen.filter(t => ['5m', '15m', '30m'].includes(t)), triggers = short.length ? short : chosen;
  const bonus = { '5m': 0, '15m': 0.03, '30m': 0.045, '1h': 0.06, '4h': 0.06 };
  if (strategyOnly) {
    // Trend comes from swing highs and lows on the 1-hour chart, not from indicators.
    const swing = structure(frames[2]);
    regime = swing === 'UP' ? 'TRENDING_UP' : swing === 'DOWN' ? 'TRENDING_DOWN' : 'RANGING';
    const hit = myStrategy(chosen.map(t => [t, byTf[t]]), frames[2]);
    if (!hit) return flat('Waiting for a third touch or a retest with a confirmation candle');
    const { p, tf, candle, confidence } = hit, dir = p.long ? 1 : -1, stop = mark * (1 - dir * Math.abs(p.entry - p.stop) / p.entry), risk = Math.abs(mark - stop);
    const label = `${p.label}${p.stage === 'TOUCH' ? '' : ` (${p.stage.toLowerCase()})`} + ${candle}`;
    return { direction: p.long ? 'LONG' : 'SHORT', confidence, regime, tf, stop, tp1: mark + dir * 1.5 * risk, tp2: mark + dir * Math.max(2 * risk, Math.abs(p.tp2 - p.entry) / p.entry * mark), lines: p.lines, note: `${tf} ${label}`,
      setup: { name: `${p.pattern}_${p.stage}`, label, text: `${label} on the ${tf} chart` } };
  }
  const found = chosen.flatMap(tf => detectPatterns(byTf[tf]).filter(p => p.quality >= 0.78).map(p => ({ p, tf }))).sort((a, b) => b.p.quality + bonus[b.tf] - a.p.quality - bonus[a.tf]);
  for (const { p, tf } of found) {
    const dir = p.long ? 1 : -1, aligned = views.slice(2).filter(v => v.score * dir > 0.1).length, against = views.slice(2).filter(v => v.score * dir < -0.35).length;
    if (against >= 2 && !(p.stage === 'RETEST' || p.quality >= 0.85)) continue;
    const crowded = p.long ? fundingRate > 0.0008 : fundingRate < -0.0008;
    const confidence = clip(0.4 + 0.45 * p.quality + 0.05 * aligned - 0.1 * against - (crowded ? 0.05 : 0), 0, 0.97);
    if (confidence < minConfidence) continue;
    const at = x => mark * (1 + dir * Math.abs(x - p.entry) / p.entry), label = p.stage === 'TOUCH' ? p.label : `${p.label} (${p.stage.toLowerCase()})`;
    return { direction: p.long ? 'LONG' : 'SHORT', confidence, regime, tf, stop: mark * (1 - dir * Math.abs(p.entry - p.stop) / p.entry), tp1: at(p.tp1), tp2: at(p.tp2), lines: p.lines, note: `${aligned}/2 higher timeframes agree`,
      setup: { name: `${p.pattern}_${p.stage}`, label, text: `${label} on the ${tf} chart` } };
  }
  const combined = views.reduce((s, v, i) => s + WEIGHTS[i] * v.score, 0), sign = combined > 0 ? 1 : -1, long = sign > 0;
  const agree = views.filter(v => v.score * sign > 0.1).length / 4;
  if (Math.abs(combined) < 0.3 || agree < 2 / 3) return flat(`No confluence (score ${combined.toFixed(2)})`);
  if (views.slice(2).some(v => v.score * sign <= 0.1)) return flat('1h and 4h do not agree');
  if (h.adx < 18) return flat(`1h trend too weak (ADX ${h.adx.toFixed(0)})`);
  let setup, tf;
  for (const t of triggers) { const s = detectSetup(byTf[t], long, t); if (s && (!setup || s.strength > setup.strength)) { setup = s; tf = t; } }
  if (!setup) return flat(triggers.length ? 'Trend without a trigger setup' : 'No timeframe allowed in Settings');
  const [base, second] = views;
  if (base.ext > (/BREAK|SQUEEZE/.test(setup.name) ? 3 : 2)) return flat('Price overextended');
  if (base.volZ < -0.5) return flat('Volume is dry');
  const fz = zLast(funding), penalty = ((long ? fz > 2 : fz < -2) ? 0.1 : 0) + (Math.abs(zLast(openInterest)) > 2.5 ? 0.05 : 0);
  const confidence = clip(-penalty + Math.min(1, Math.abs(combined) / 0.7) * (0.55 + 0.45 * agree) + (base.volZ > 1 ? 0.05 : 0) + (setup.strength >= 0.6 ? 0.05 : 0), 0, 1);
  if (confidence < minConfidence) return flat(`Confidence ${confidence.toFixed(2)} too low`);
  const ref = Math.max(base.atr, second.atr), dist = Math.max(1.8 * base.atr, 1.2 * second.atr, 0.004 * mark);
  const near = levels(frames[1])[long ? 'lo' : 'hi'].filter(x => long ? x >= mark - 3 * ref && x < mark : x > mark && x <= mark + 3 * ref);
  const stop = !near.length ? mark - sign * dist : long ? Math.min(mark - dist, Math.max(...near) - 0.2 * ref) : Math.max(mark + dist, Math.min(...near) + 0.2 * ref);
  const r = Math.abs(mark - stop);
  return { direction: long ? 'LONG' : 'SHORT', confidence, regime, setup, tf, stop, tp1: mark + sign * 1.5 * r, tp2: mark + sign * 3 * r, note: `score ${combined.toFixed(2)}, ADX ${h.adx.toFixed(0)}` };
}
