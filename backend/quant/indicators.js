// Full-series indicators on plain arrays. One pass each, so the backtest and the live engine share the same maths.
// Conventions match setups.js: EMAs are seeded with the first value, ATR/RSI/ADX use Wilder smoothing (alpha 1/n).
export const ewm = (a, alpha) => { const out = new Float64Array(a.length); let p = a[0]; for (let i = 0; i < a.length; i++) out[i] = p += alpha * (a[i] - p); return out; };
export const ema = (a, n) => ewm(a, 2 / (n + 1));
export function trueRange(h, l, c) {
  const out = new Float64Array(c.length);
  for (let i = 0; i < c.length; i++) out[i] = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i];
  return out;
}
export const atr = (h, l, c, n = 14) => ewm(trueRange(h, l, c), 1 / n);
export function rsi(c, n = 14) {
  const g = new Float64Array(c.length), d = new Float64Array(c.length);
  for (let i = 1; i < c.length; i++) { const x = c[i] - c[i - 1]; g[i] = Math.max(x, 0); d[i] = Math.max(-x, 0); }
  const ag = ewm(g, 1 / n), ad = ewm(d, 1 / n), out = new Float64Array(c.length);
  for (let i = 0; i < c.length; i++) out[i] = ad[i] ? 100 - 100 / (1 + ag[i] / ad[i]) : 100;
  return out;
}
// Wilder ADX. The first 2n values are warm-up and should not be trusted.
export function adx(h, l, c, n = 14) {
  const len = c.length, pdm = new Float64Array(len), mdm = new Float64Array(len);
  for (let i = 1; i < len; i++) {
    const up = h[i] - h[i - 1], down = l[i - 1] - l[i];
    pdm[i] = up > down && up > 0 ? up : 0; mdm[i] = down > up && down > 0 ? down : 0;
  }
  const a = atr(h, l, c, n), p = ewm(pdm, 1 / n), m = ewm(mdm, 1 / n), dx = new Float64Array(len);
  for (let i = 0; i < len; i++) { const pdi = a[i] ? p[i] / a[i] : 0, mdi = a[i] ? m[i] / a[i] : 0, s = pdi + mdi; dx[i] = s ? 100 * Math.abs(pdi - mdi) / s : 0; }
  return ewm(dx, 1 / n);
}
// Highest high / lowest low of the n bars BEFORE i (the current bar is excluded, so a close above it is a breakout).
export function donchian(h, l, n) {
  const hi = new Float64Array(h.length).fill(NaN), lo = new Float64Array(h.length).fill(NaN);
  for (let i = n; i < h.length; i++) { let a = -Infinity, b = Infinity; for (let j = i - n; j < i; j++) { if (h[j] > a) a = h[j]; if (l[j] < b) b = l[j]; } hi[i] = a; lo[i] = b; }
  return { hi, lo };
}
export function sma(a, n) {
  const out = new Float64Array(a.length).fill(NaN); let s = 0;
  for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
// Median of the previous n values of a, at every index (NaN until n values exist).
export function rollingMedian(a, n) {
  const out = new Float64Array(a.length).fill(NaN);
  for (let i = n; i < a.length; i++) { const w = Array.from(a.subarray(i - n, i)).sort((x, y) => x - y); out[i] = (w[(n - 1) >> 1] + w[n >> 1]) / 2; }
  return out;
}
