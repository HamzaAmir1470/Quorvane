// Optional research-based rules. All are off unless switched on in Settings.
import { ema, ewm, tr } from './setups.js';
const clip = (x, a, b) => Math.max(a, Math.min(b, x));
// Both features come from closed 1h candles.
export function features(h1) {
  const c = h1.map(x => x.c), atr = ewm(tr(h1), 1 / 14), pct = atr.map((a, i) => a / c[i]).slice(-200).sort((a, b) => a - b);
  const d = c.slice(-101).map((v, i, a) => i ? v - a[i - 1] : 0).slice(1), sd = Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length) || 1;
  const trend = [[8, 24], [16, 48], [32, 96]].reduce((s, [f, l]) => s + Math.tanh((ema(c, f).at(-1) - ema(c, l).at(-1)) / (sd * Math.sqrt(l))), 0) / 3;
  return { trend, atr: atr.at(-1), vol: atr.at(-1) / c.at(-1) / pct[pct.length >> 1] };
}
const sigmoid = z => 1 / (1 + Math.exp(-z));
const inputs = t => [1, t.confidence, t.trend, t.vol, t.pattern];
export const predict = (w, t) => sigmoid(inputs(t).reduce((s, x, i) => s + x * w[i], 0));
// Meta-labelling: logistic regression that estimates whether a signal will win.
export function train(trades, rounds = 2000) {
  const w = [0, 0, 0, 0, 0];
  for (let k = 0; k < rounds; k++) {
    const g = [0, 0, 0, 0, 0];
    for (const t of trades) { const err = predict(w, t) - (t.r > 0); inputs(t).forEach((x, i) => g[i] += err * x); }
    w.forEach((_, i) => w[i] -= 0.1 * (g[i] / trades.length + (i ? 0.01 * w[i] : 0)));
  }
  return w;
}
export function gate(cfg, sig, positions, model) {
  const side = sig.direction === 'LONG' ? 1 : -1, f = sig.features, no = why => ({ why, mult: 0 });
  if (cfg.use_trend && f.trend * side < -0.1) return no('against the multi-horizon trend');
  if (cfg.use_corr && positions.filter(p => p.side === sig.direction).length >= 2) return no('already two positions on this side');
  if (cfg.use_meta && model && predict(model.w, { ...sig, trend: f.trend * side, vol: f.vol, pattern: sig.pattern }) < model.cut) return no('model expects a loss');
  return { why: '', mult: cfg.use_vol ? clip(1 / f.vol, 0.25, 1) : 1 };
}
export const trail = (p, price) => {
  if (!p.atr) return;
  p.stop = p.side === 'LONG' ? Math.max(p.stop, price - 3 * p.atr) : Math.min(p.stop, price + 3 * p.atr);
};
const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), p = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - p : p; };
const inverse = q => { let lo = -8, hi = 8; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; cdf(m) < q ? lo = m : hi = m; } return lo; };
const moments = a => { const m = a.reduce((s, x) => s + x, 0) / a.length, k = n => a.reduce((s, x) => s + (x - m) ** n, 0) / a.length, sd = Math.sqrt(k(2)) || 1; return { sr: m / sd, skew: k(3) / sd ** 3, kurt: k(4) / sd ** 4 }; };
// Deflated Sharpe Ratio (Bailey and Lopez de Prado): chance the edge is real after trying several variants.
export function deflated(returns, sharpes) {
  if (returns.length < 30 || sharpes.length < 2) return null;
  const m = sharpes.reduce((s, x) => s + x, 0) / sharpes.length, v = sharpes.reduce((s, x) => s + (x - m) ** 2, 0) / (sharpes.length - 1), N = sharpes.length, g = 0.5772156649;
  const sr0 = Math.sqrt(v) * ((1 - g) * inverse(1 - 1 / N) + g * inverse(1 - 1 / (N * Math.E))), s = moments(returns);
  return cdf((s.sr - sr0) * Math.sqrt(returns.length - 1) / Math.sqrt(Math.max(1e-9, 1 - s.skew * s.sr + (s.kurt - 1) / 4 * s.sr ** 2)));
}
export const sharpe = a => a.length ? moments(a).sr : 0;
