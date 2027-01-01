// "My strategy": swing-structure trend, third touch, and breakout + retest, always with a confirmation candle.
import { tr, ewm } from './setups.js';
import { detectPatterns } from './patterns.js';
import { detectChannels } from './channels.js';
const REVERSAL = /^(DOUBLE_|HEAD_|INV_HEAD)/, CONTINUATION = /(FLAG|PENNANT|TRIANGLE)/, LINE = /(_TOUCH|CHANNEL)/;

// Higher highs and higher lows are an uptrend, lower highs and lower lows a downtrend, anything else is sideways.
export function structure(k) {
  const highs = [], lows = [];
  for (let i = Math.max(4, k.length - 150); i < k.length - 4; i++) {
    const w = k.slice(i - 4, i + 5);
    if (k[i].h === Math.max(...w.map(x => x.h))) highs.push(k[i].h);
    if (k[i].l === Math.min(...w.map(x => x.l))) lows.push(k[i].l);
  }
  if (highs.length < 2 || lows.length < 2) return 'SIDE';
  const [h1, h2] = highs.slice(-2), [l1, l2] = lows.slice(-2);
  return h2 > h1 && l2 > l1 ? 'UP' : h2 < h1 && l2 < l1 ? 'DOWN' : 'SIDE';
}
// The evidence candle that must close at the level.
export function confirmation(k, long) {
  const x = k.at(-1), p = k.at(-2), range = x.h - x.l, body = Math.abs(x.c - x.o);
  if (!(range > 0)) return null;
  const upper = x.h - Math.max(x.o, x.c), lower = Math.min(x.o, x.c) - x.l, wick = long ? lower : upper, other = long ? upper : lower;
  if (body <= 0.1 * range) return wick >= 0.6 * range ? (long ? 'dragonfly doji' : 'gravestone doji') : wick >= 0.3 * range ? 'doji' : null;
  if (wick >= 2 * body && other <= body) return long ? 'hammer' : 'shooting star';
  const engulfs = long ? p.c < p.o && x.c > x.o && x.c >= p.o && x.o <= p.c : p.c > p.o && x.c < x.o && x.c <= p.o && x.o >= p.c;
  return engulfs ? 'engulfing candle' : null;
}
// Reversals belong at the top or bottom of the chart. Continuations need a strong move leading into them.
export function placed(k, p) {
  const window = k.slice(-200), points = p.lines.flatMap(l => [l.x1, l.x2]).filter(x => x < k.slice(-300).length);
  const start = Math.max(0, Math.min(...points));
  if (REVERSAL.test(p.pattern)) {
    const hi = Math.max(...window.map(x => x.h)), lo = Math.min(...window.map(x => x.l)), part = k.slice(start);
    return p.long ? Math.min(...part.map(x => x.l)) <= lo + 0.25 * (hi - lo) : Math.max(...part.map(x => x.h)) >= hi - 0.25 * (hi - lo);
  }
  if (CONTINUATION.test(p.pattern)) {
    const atr = ewm(tr(k), 1 / 14).at(-1), move = k[start].c - k[Math.max(0, start - 30)].c;
    return move * (p.long ? 1 : -1) >= 3 * atr;
  }
  return true;
}
export function myStrategy(timeframes, higher) {
  const trend = structure(higher), found = [];
  for (const [tf, k] of timeframes) {
    const local = structure(k);
    for (const p of [...detectPatterns(k, { doji: true }), ...detectChannels(k, { retest: true })]) {
      const long = p.long, against = trend === (long ? 'DOWN' : 'UP');
      if (!['RETEST', 'TOUCH', 'BOUNCE'].includes(p.stage)) continue;   // never chase the first breakout candle
      if (!REVERSAL.test(p.pattern) && !CONTINUATION.test(p.pattern) && !LINE.test(p.pattern)) continue;
      if (LINE.test(p.pattern) && p.stage !== 'RETEST' && (against || local === (long ? 'DOWN' : 'UP') || (p.pattern !== 'CHANNEL' && local !== (long ? 'UP' : 'DOWN')))) continue;
      const candle = confirmation(k, long);
      if (!candle || !placed(k, p)) continue;
      const agrees = trend === (long ? 'UP' : 'DOWN');
      found.push({ p, tf, candle, confidence: 0.8 + (agrees ? 0.07 : 0) + (candle === 'doji' ? 0 : 0.03) });
    }
  }
  return found.sort((a, b) => b.confidence - a.confidence || b.p.quality - a.p.quality)[0] ?? null;
}
