// Turns history into time-stamped signals for the simulator, using the engine's own decision code.
// Every decision only sees candles that had closed at that moment. The entry is the next 5m open.
import { evaluate, trendScore } from '../signal.js';
import { fuse } from '../fundamental.js';
import { prepare, prepare4h, decide, regimeAt, lastClosed, DEFAULTS, prepareSwing, decideSwing, SWING } from '../quant/trendpro.js';
import { window, windowAt } from './data.js';

const fundingAt = (funding, t) => {
  let lo = 0, hi = funding.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (funding[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
};
// Bitcoin bias used by the engine's veto (fundamental.js fuse): 0.4 x 1h trend + 0.6 x 4h trend.
export function btcBiasSeries(btc1h, btc4h) {
  // windowAt, not window: this function is shared by every symbol and strategy, so calls do not arrive in time order.
  const w1 = windowAt(btc1h), w4 = windowAt(btc4h), cache = new Map();
  return t => {
    const key = Math.floor(t / 36e5);
    if (!cache.has(key)) { const a = w1(t), b = w4(t); cache.set(key, a.length < 210 || b.length < 210 ? 0 : 0.4 * trendScore(a) + 0.6 * trendScore(b)); }
    return cache.get(key);
  };
}

// Trend Pro, decided at every closed 1h candle from `from` on.
export function trendProSignals({ symbol, h1, h4, funding, btc4h, bias, from, params = DEFAULTS, minConfidence = 0.8 }) {
  const f = prepare(h1, h4), b = symbol === 'BTCUSDT' ? null : prepare4h(btc4h), out = [];
  for (let i = 0; i < h1.length; i++) {
    const t = h1[i].end;
    if (t < from) continue;
    const fi = fundingAt(funding, t), btc = b ? regimeAt(b, lastClosed(b.end4, t), params) : null;
    const sig = decide(f, i, { funding: fi >= 0 ? funding[fi].rate : 0, btc }, params);
    if (sig.direction === 'FLAT') continue;
    const fused = fuse(sig, undefined, 0.55, symbol === 'BTCUSDT' ? 0 : bias(t));
    if (fused.direction === 'FLAT' || fused.confidence < minConfidence) continue;
    out.push({ t: t + 1, direction: sig.direction, stop: sig.stop, tp1: sig.tp1, tp2: sig.tp2, atr: sig.atr, exits: sig.exits, size: fused.size, setup: sig.setup.name, confidence: fused.confidence });
  }
  return out;
}

// The original engines: confluence scoring (default) or "my strategy" (strategyOnly), decided every 15 minutes.
// frames: { '5m': [...], '15m': [...], '1h': [...], '4h': [...] } as candle objects with `end`.
export function legacySignals({ symbol, frames, funding, bias, from, to, strategyOnly = false, minConfidence = 0.8, allowed = ['5m', '15m', '1h'], step = 1, progress }) {
  const views = ['5m', '15m', '1h', '4h'].map(k => window(frames[k])), out = [], bars = frames['15m'].filter(x => x.end >= from && x.end < to);
  let n = 0;
  for (let k = 0; k < bars.length; k += step) {
    const bar = bars[k], t = bar.end, fr = views.map(v => v(t));
    const fi = fundingAt(funding, t), rates = funding.slice(Math.max(0, fi - 47), fi + 1).map(x => x.rate);
    // The engine prices entries off the latest 5m close.
    const mark = fr[0].at(-1)?.c ?? bar.c;
    const tech = evaluate(fr, mark, 0.55, { funding: rates, fundingRate: rates.at(-1) ?? 0, allowed, strategyOnly });
    if (progress && ++n % 2000 === 0) progress(n, bars.length);
    if (tech.direction === 'FLAT') continue;
    const fused = fuse(tech, undefined, 0.55, symbol === 'BTCUSDT' ? 0 : bias(t));
    if (fused.direction === 'FLAT' || fused.confidence < minConfidence) continue;
    out.push({ t: t + 1, direction: tech.direction, stop: tech.stop, tp1: tech.tp1, tp2: tech.tp2, size: fused.size, setup: tech.setup?.name ?? 'SCORE', confidence: fused.confidence });
  }
  return out;
}
// The engine keeps a 10-minute cooldown per pair between signals (settings.cooldown).
export const cooldown = (list, ms = 6e5) => { let last = -Infinity; return list.filter(s => s.t - last >= ms ? (last = s.t, true) : false); };

// Trend Swing, decided at every closed 4h candle.
export function swingSignals({ symbol, h4, funding, btc4h, bias, from, params = SWING, minConfidence = 0.8 }) {
  const f = prepareSwing(h4), b = symbol === 'BTCUSDT' ? null : prepare4h(btc4h), out = [];
  for (let j = 0; j < h4.length; j++) {
    const t = h4[j].end;
    if (t < from) continue;
    const fi = fundingAt(funding, t), btc = b ? regimeAt(b, lastClosed(b.end4, t), params) : null;
    const sig = decideSwing(f, j, { funding: fi >= 0 ? funding[fi].rate : 0, btc }, params);
    if (sig.direction === 'FLAT') continue;
    const fused = fuse(sig, undefined, 0.55, symbol === 'BTCUSDT' ? 0 : bias(t));
    if (fused.direction === 'FLAT' || fused.confidence < minConfidence) continue;
    out.push({ t: t + 1, direction: sig.direction, stop: sig.stop, tp1: sig.tp1, tp2: sig.tp2, atr: sig.atr, exits: sig.exits, size: fused.size, setup: sig.setup.name, confidence: fused.confidence });
  }
  return out;
}
