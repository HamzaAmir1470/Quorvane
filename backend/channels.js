// Parallel price channels: a bounce off the edge, or a close that breaks out of it.
import { tr, ewm } from './setups.js';
function fit(p) {
  const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length;
  const m = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / p.reduce((s, q) => s + (q[0] - mx) ** 2, 0);
  return { m, at: x => my + m * (x - mx) };
}
export function detectChannels(k, { retest = false } = {}) {
  k = k.slice(-300);
  if (k.length < 120) return [];
  const n = k.length, L = n - 1, atr = ewm(tr(k), 1 / 14)[L], highs = [], lows = [];
  for (let i = Math.max(4, n - 120); i < n - 4; i++) {
    const w = k.slice(i - 4, i + 5);
    if (k[i].h === Math.max(...w.map(x => x.h))) highs.push([i, k[i].h]);
    if (k[i].l === Math.min(...w.map(x => x.l))) lows.push([i, k[i].l]);
  }
  if (highs.length < 2 || lows.length < 2 || highs.length + lows.length < 5) return [];
  const up = fit(highs), dn = fit(lows), x0 = Math.min(highs[0][0], lows[0][0]), width = up.at(L) - dn.at(L);
  if (L - x0 < 30 || width < 4 * atr || Math.abs(up.m - dn.m) * (L - x0) > 0.25 * width) return [];
  const inside = k.slice(x0, L).filter((x, j) => x.c <= up.at(x0 + j) + 0.5 * atr && x.c >= dn.at(x0 + j) - 0.5 * atr).length;
  if (inside < 0.95 * (L - x0)) return [];
  const move = (up.m + dn.m) / 2 * (L - x0), trend = move > width / 2 ? 'Ascending' : move < -width / 2 ? 'Descending' : 'Sideways';
  const c = k[L], prev = k[L - 1], out = [];
  const add = (long, stage, stopAt, far) => {
    const dir = long ? 1 : -1, entry = c.c, risk = Math.max(Math.abs(entry - stopAt), 0.0025 * entry);
    if (risk > 0.06 * entry) return;
    const tp2 = entry + dir * Math.min(4 * risk, Math.max(2 * risk, Math.abs(far - entry)));
    out.push({ pattern: 'CHANNEL', label: `${trend} channel`, stage, long, entry, stop: entry - dir * risk, tp1: entry + dir * 1.5 * risk, tp2, quality: 0.8,
      lines: [['upper line', up], ['lower line', dn]].map(([name, f]) => ({ name, x1: x0, y1: f.at(x0), x2: L + 3, y2: f.at(L + 3) })) });
  };
  // Retest: broke out in the last 16 candles and has now come back to the line.
  if (retest) for (const [long, f] of [[true, up], [false, dn]]) {
    const dir = long ? 1 : -1, beyond = i => (k[i].c - f.at(i)) * dir;
    const first = [...Array(16).keys()].map(j => L - 16 + j).find(i => i > x0 && beyond(i) > 0.3 * atr);
    if (first === undefined || first > L - 3 || beyond(first - 1) > 0.3 * atr) continue;
    const held = k.slice(first).every((x, j) => (x.c - f.at(first + j)) * dir > -0.4 * atr);
    if (held && ((long ? c.l : c.h) - f.at(L)) * dir <= 0.4 * atr && beyond(L) > 0) add(long, 'RETEST', (long ? Math.min(c.l, f.at(L)) : Math.max(c.h, f.at(L))) - dir * 0.5 * atr, c.c + dir * width);
  }
  if (out.length) return out;
  if (c.c > up.at(L) + 0.3 * atr && prev.c <= up.at(L - 1) + 0.3 * atr) add(true, 'BREAKOUT', up.at(L) - atr, c.c + width);
  else if (c.c < dn.at(L) - 0.3 * atr && prev.c >= dn.at(L - 1) - 0.3 * atr) add(false, 'BREAKOUT', dn.at(L) + atr, c.c - width);
  else if (trend !== 'Descending' && c.l <= dn.at(L) + 0.4 * atr && c.c > dn.at(L) && c.c > c.o) add(true, 'BOUNCE', Math.min(c.l, dn.at(L)) - 0.5 * atr, up.at(L));
  else if (trend !== 'Ascending' && c.h >= up.at(L) - 0.4 * atr && c.c < up.at(L) && c.c < c.o) add(false, 'BOUNCE', Math.max(c.h, up.at(L)) + 0.5 * atr, dn.at(L));
  return out;
}
