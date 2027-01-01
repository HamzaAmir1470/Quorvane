// Port of engine/analysis/technical/setups.py. Input: closed candles {o,h,l,c,v}.
export const ewm = (a, alpha) => { let p = a[0]; return a.map(v => p += alpha * (v - p)); };
export const ema = (a, n) => ewm(a, 2 / (n + 1));
export function rsi(c) {
  const d = c.slice(1).map((v, i) => v - c[i]);
  const g = ewm(d.map(x => Math.max(x, 0)), 1 / 14).at(-1), l = ewm(d.map(x => Math.max(-x, 0)), 1 / 14).at(-1);
  return l ? 100 - 100 / (1 + g / l) : 100;
}
export const tr = k => k.map((x, i) => i ? Math.max(x.h - x.l, Math.abs(x.h - k[i - 1].c), Math.abs(x.l - k[i - 1].c)) : x.h - x.l);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const bands = c => { const w = c.slice(-20), m = mean(w), s = std(w); return { up: m + 2 * s, lo: m - 2 * s, width: 4 * s / m }; };

export function detectSetup(k, long, timeframe) {
  if (k.length < 130) return null;
  const c = k.map(x => x.c), last = k.at(-1), prev = k.at(-2), found = [];
  const add = (name, label, strength, text) => found.push({ name, label, strength, text: `${text} on the ${timeframe} chart` });
  const vols = k.slice(-50).map(x => x.v), sd = std(vols), vz = sd ? (last.v - mean(vols)) / sd : 0;
  const atr = ewm(tr(k), 1 / 14).at(-1), range = last.h - last.l, candleBody = Math.abs(last.c - last.o);
  const priorVolume = mean(k.slice(-21, -1).map(x => x.v));
  const confirmedClose = long ? last.c >= last.l + 0.75 * range : last.c <= last.l + 0.25 * range;
  const confirmedBreakout = range >= 0.8 * atr && candleBody >= 0.35 * atr && confirmedClose && priorVolume > 0 && last.v >= 1.2 * priorVolume;
  const window = k.slice(-21, -1), level = long ? Math.max(...window.map(x => x.h)) : Math.min(...window.map(x => x.l));
  if ((long ? last.c > level + 0.1 * atr : last.c < level - 0.1 * atr) && confirmedBreakout)
    add(long ? 'BREAKOUT' : 'BREAKDOWN', long ? 'Breakout' : 'Breakdown', vz >= 0.5 ? 0.9 : 0.7, `Close broke ${long ? 'above the 20-bar high' : 'below the 20-bar low'} (${+level.toPrecision(6)})${vz >= 1 ? ' on a volume spike' : ''}`);

  const widths = [];
  for (let i = Math.max(20, k.length - 119); i <= k.length; i++) widths.push(bands(c.slice(0, i)).width);
  const sorted = [...widths].sort((a, b) => a - b), q = (sorted.length - 1) * 0.2, j = Math.floor(q);
  const b = bands(c);
  if (Math.min(...widths.slice(-6, -1)) <= sorted[j] + (sorted[j + 1] - sorted[j]) * (q - j) && (long ? last.c > b.up : last.c < b.lo) && confirmedBreakout)
    add('SQUEEZE_BREAKOUT', long ? 'Squeeze breakout' : 'Squeeze breakdown', 0.85, long ? 'Breakout upward from a Bollinger Band squeeze' : 'Breakdown downward from a Bollinger Band squeeze');

  const e20 = ema(c, 20).at(-1), e50 = ema(c, 50).at(-1), r = rsi(c), recent = k.slice(-4);
  if (long && e20 > e50 && Math.min(...recent.map(x => x.l)) <= e20 * 1.001 && last.c > e20 && r >= 40 && r <= 65)
    add('TREND_PULLBACK', 'Trend pullback', 0.75, 'Pullback to the 20 EMA in an uptrend and buyers held the line');
  if (!long && e20 < e50 && Math.max(...recent.map(x => x.h)) >= e20 * 0.999 && last.c < e20 && r >= 35 && r <= 60)
    add('TREND_PULLBACK', 'Trend pullback', 0.75, 'Bounce to the 20 EMA in a downtrend and sellers held the line');

  const { o, h, l, c: close } = last, body = Math.abs(close - o), pbody = Math.abs(prev.c - prev.o);
  const lower = Math.min(o, close) - l, upper = h - Math.max(o, close);
  const confirmedReversal = range >= 0.8 * atr && priorVolume > 0 && last.v >= priorVolume && confirmedClose;
  if (long) {
    if (confirmedReversal && body >= 0.3 * atr && prev.c < prev.o && close > o && close >= prev.o && o <= prev.c && body > pbody) add('BULLISH_ENGULFING', 'Bullish engulfing', 0.65, 'Bullish engulfing candle');
    else if (confirmedReversal && body > 0 && lower >= 2 * body && upper <= 0.5 * body && prev.c < prev.o) add('HAMMER', 'Hammer', 0.65, 'Hammer candle, lower prices were rejected');
  } else {
    if (confirmedReversal && body >= 0.3 * atr && prev.c > prev.o && close < o && close <= prev.o && o >= prev.c && body > pbody) add('BEARISH_ENGULFING', 'Bearish engulfing', 0.65, 'Bearish engulfing candle');
    else if (confirmedReversal && body > 0 && upper >= 2 * body && lower <= 0.5 * body && prev.c > prev.o) add('SHOOTING_STAR', 'Shooting star', 0.65, 'Shooting star candle, higher prices were rejected');
  }

  const fast = ema(c, 12), slow = ema(c, 26), line = fast.map((v, i) => v - slow[i]).slice(25);
  const sig = ema(line, 9), now = line.at(-1) - sig.at(-1), before = line.at(-2) - sig.at(-2);
  if (long ? before <= 0 && now > 0 : before >= 0 && now < 0) add('MACD_CROSS', 'MACD cross', 0.6, `MACD ${long ? 'bullish' : 'bearish'} crossover`);
  return found.sort((a, b) => b.strength - a.strength)[0] ?? null;
}
