// Port of double top/bottom and head and shoulders from patterns.py. Bottoms are tops on mirrored prices.
import { tr, ewm } from './setups.js';
const max = a => Math.max(...a), sum = a => a.reduce((s, x) => s + x, 0);
const volOk = (b, i, f = 1.2) => { const lo = Math.max(0, i - 20); return i > lo && b.v[i] >= f * sum(b.v.slice(lo, i)) / (i - lo); };
let allowDoji = false;
function bearish(b, i) {
  const span = b.h[i] - b.l[i];
  if (allowDoji && span > 0 && Math.abs(b.o[i] - b.c[i]) <= 0.1 * span && b.h[i] - Math.max(b.o[i], b.c[i]) >= 0.3 * span) return 'PIN';
  const o = b.o[i], h = b.h[i], l = b.l[i], c = b.c[i], range = h - l;
  if (range <= 0 || c >= o || i < 1) return null;
  const body = o - c, upper = h - o, lower = c - l, po = b.o[i - 1], pc = b.c[i - 1];
  if (pc > po && o >= pc && c <= po && body > Math.abs(pc - po)) return 'ENGULF';
  if (upper >= 2 * body && lower <= 0.6 * body) return 'PIN';
  if (upper >= 0.55 * range) return 'REJECT';
  return body >= 0.55 * range && c - l <= 0.3 * range && body >= 0.5 * b.a[i] ? 'STRONG' : null;
}
function pivots(v, n, better, offset = 0) {
  const out = [];
  for (let i = n; i < v.length - n; i++) if (v.slice(i - n, i).every(x => !better(x, v[i])) && v.slice(i + 1, i + n + 1).every(x => better(v[i], x))) out.push([i + offset, v[i]]);
  return out;
}
const higher = (a, b) => a > b, lower = (a, b) => a < b;
function fit(p) {
  const mx = sum(p.map(q => q[0])) / p.length, my = sum(p.map(q => q[1])) / p.length;
  const m = sum(p.map(q => (q[0] - mx) * (q[1] - my))) / sum(p.map(q => (q[0] - mx) ** 2)), c = my - m * mx;
  return { at: x => m * x + c, m, res: max(p.map(q => Math.abs(q[1] - m * q[0] - c))) };
}
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const line = (name, x1, x2, f) => [name, x1, f(x1), x2, f(x2)];

function trendTouch(b, ph, pl) {
  const n = b.c.length, L = n - 1, cand = ph.filter(p => p[0] >= n - 160 && p[0] <= L - 3);
  let best = null, key = [0, 0];
  for (let x = 0; x < cand.length; x++) for (let y = x + 1; y < cand.length; y++) {
    const [i1, p1] = cand[x], [i2, p2] = cand[y], slope = (p2 - p1) / (i2 - i1);
    if (i2 - i1 < 8 || slope > 0 || Math.abs(slope) * 100 > 0.12 * Math.abs(p1)) continue;
    const t = [];
    for (const p of cand) if (p[0] >= i1 && Math.abs(p[1] - (p1 + slope * (p[0] - i1))) <= b.tol[p[0]] && (!t.length || p[0] - t.at(-1)[0] >= 10)) t.push(p);
    if (t.length < 2 || L - t.at(-1)[0] < 6 || L - t[0][0] < 30) continue;
    const f = fit(t), x0 = t[0][0];
    if (f.m > 0 || f.res > 1.5 * b.tol[t.at(-1)[0]]) continue;
    let ok = true;
    for (let i = x0; ok && i < L; i++) ok = b.c[i] <= f.at(i) + b.tol[i] && b.h[i] <= f.at(i) + 1.5 * b.tol[i];
    ok &&= t.every(([s], i) => { const e = t[i + 1]?.[0] ?? L; let d = -Infinity; for (let j = s; j < e; j++) d = Math.max(d, f.at(j) - b.l[j]); return d >= 2.5 * b.a[e]; });
    const kind = bearish(b, L);
    if (!ok || !kind || b.c[L] >= f.at(L) || (kind === 'STRONG' && !volOk(b, L))) continue;
    for (const k of [L, L - 1]) {
      const at = f.at(k);
      if (!(at - b.tol[k] <= b.h[k] && b.h[k] <= at + 1.5 * b.tol[k])) continue;
      if (k === L - 1 && !(b.c[L] < b.l[k] && b.c[k] < at + 0.5 * b.tol[k])) continue;
      const entry = b.c[L], stop = Math.max(b.h[L], b.h[k], f.at(L)) + 0.3 * b.a[L], lows = pl.filter(p => p[0] >= n - 100 && p[1] < entry - b.a[L]).map(p => p[1]), count = t.length + 1;
      if (count > key[0] || (count === key[0] && t.at(-1)[0] > key[1])) {
        key = [count, t.at(-1)[0]];
        best = { pattern: 'RES_TOUCH', stage: 'TOUCH', entry, stop, touches: count, target: lows.length ? entry - Math.min(...lows) : 3 * (stop - entry),
          quality: quality(0.55, 'TOUCH', b, 0.06 * Math.min(count - 3, 2) + (kind === 'ENGULF' || kind === 'PIN' ? 0.12 : 0.04) + (volOk(b, L) ? 0.05 : 0)), lines: [line('trendline', x0, L + 3, f.at)] };
      }
      break;
    }
  }
  return best;
}
function window_(b, hp, lp) {
  const L = b.c.length - 1;
  if (hp.length < 2 || lp.length < 2 || hp.length + lp.length < 5) return null;
  const up = fit(hp), lo = fit(lp), x0 = Math.min(hp[0][0], lp[0][0]), atr = median(b.a.slice(x0));
  const tol = Math.max(0.8 * atr, 0.0015 * Math.abs(b.c[L]));
  if (L - x0 < 20 || up.res > tol || lo.res > tol) return null;
  const w0 = up.at(x0) - lo.at(x0), w1 = up.at(L) - lo.at(L);
  if (w0 <= 0 || w1 <= 0 || w0 < 4 * atr || w1 < 0.12 * w0 || w1 > 0.7 * w0) return null;
  const du = up.m * (L - x0), dl = lo.m * (L - x0), flat = 0.15 * w0;
  const code = Math.abs(dl) <= flat && du < -flat ? 'DESC_TRIANGLE' : du < -flat && dl > flat ? 'SYM_TRIANGLE' : du > flat && dl > flat && dl > du ? 'RISING_WEDGE' : null;
  if (!code) return null;
  let above = 0;
  for (let i = x0; i < L; i++) if (b.c[i] > up.at(i) + b.tol[i]) above++;
  const st = above <= 3 && stage(b, lo.at, x0);
  if (!st) return null;
  const entry = b.c[L], touches = hp.length + lp.length;
  return { pattern: code, stage: st.name, entry, touches, stop: stopAbove(b, st, lo.at(L) + Math.max(1.2 * b.a[L], 0.35 * w1)), target: entry - (lo.at(L) - w0),
    quality: quality(0.58, st.name, b, 0.1 * Math.min(touches - 5, 3) / 3 + 0.07 * Math.min((L - x0) / 50, 1) + (code === 'SYM_TRIANGLE' ? 0 : 0.05)),
    lines: [line('upper line', x0, L + 3, up.at), line('lower line', x0, L + 3, lo.at)] };
}
function converging(b, ph, pl) {
  const n = b.c.length, inside = p => p[0] >= n - 100 && p[0] <= n - 3, hp = ph.filter(inside), lp = pl.filter(inside);
  let best = null;
  for (const s of [...new Set([...hp, ...lp].map(p => p[0]))].sort((x, y) => x - y)) {
    const h = window_(b, hp.filter(p => p[0] >= s), lp.filter(p => p[0] >= s));
    if (h && (!best || h.touches > best.touches || (h.touches === best.touches && h.quality > best.quality))) best = h;
  }
  return best;
}
function flag(b, ph, pl) {
  const n = b.c.length, L = n - 1;
  let best = null;
  for (const [i1, p1] of pl.filter(p => p[0] >= n - 45 && p[0] <= n - 8)) for (const [i0, p0] of ph.filter(p => i1 - p[0] >= 4 && i1 - p[0] <= 25)) {
    const drop = p0 - p1, len = L - i1;
    if (drop < Math.max(6 * b.a[i1], 0.005 * Math.abs(p0)) || drop / (i1 - i0) < 0.35 * b.a[i1]) continue;
    const retrace = (max(b.h.slice(i1)) - p1) / drop;
    if (len < 6 || len > 35 || retrace < 0.05 || retrace > 0.55) continue;
    const sh = pivots(b.h.slice(i1), 2, higher, i1), sl = pivots(b.l.slice(i1), 2, lower, i1);
    if (sh.length < 2 || sl.length < 2) continue;
    const up = fit(sh), lo = fit(sl), w0 = up.at(i1) - lo.at(i1), w1 = up.at(L) - lo.at(L), du = up.m * len, dl = lo.m * len;
    if (w0 <= 0 || w1 <= 0) continue;
    const code = Math.abs(w1 - w0) <= 0.3 * w0 && du >= -0.1 * w0 && dl >= -0.1 * w0 ? 'BEAR_FLAG' : w1 >= 0.1 * w0 && w1 <= 0.7 * w0 && du < 0.2 * w0 && dl > -0.1 * w0 ? 'BEAR_PENNANT' : null;
    const st = code && stage(b, lo.at, i1 + 1);
    if (!st) continue;
    const entry = b.c[L], q = quality(0.6, st.name, b, 0.1 * Math.min(drop / (8 * b.a[L]), 1) + 0.08 * (1 - retrace));
    if (!best || q > best.quality) best = { pattern: code, stage: st.name, entry, quality: q, target: entry - (lo.at(L) - drop),
      stop: st.name === 'BREAKOUT' ? Math.max(up.at(L), b.h[L]) + 0.3 * b.a[L] : max(b.h.slice(st.first + 1)) + 0.4 * b.a[L],
      lines: [['pole', i0, p0, i1, p1], line('upper line', i1, L + 3, up.at), line('lower line', i1, L + 3, lo.at)] };
  }
  return best;
}
// Is the latest candle a fresh breakout below the level, or a rejected retest of it?
function stage(b, level, start) {
  const n = b.c.length, L = n - 1;
  let first = start + 1;
  while (first < n && !(b.c[first] < level(first) - 0.3 * b.a[first])) first++;
  if (first === n || first < n - 16) return null;
  const body = b.o[first] - b.c[first];
  if (first === L) return body >= 0.35 * b.a[L] && (volOk(b, L, 1.5) || body >= 1.5 * b.a[L]) ? { name: 'BREAKOUT', first } : null;
  if (first > L - 2 || !(body >= 0.5 * b.a[first])) return null;
  let touched = false;
  for (let i = first + 1; i < n; i++) { if (b.c[i] > level(i) + b.tol[i]) return null; touched ||= b.h[i] >= level(i) - b.tol[i]; }
  return touched && bearish(b, L) && b.h[L] >= level(L) - 1.5 * b.tol[L] && b.c[L] < level(L) - 0.05 * b.a[L] ? { name: 'RETEST', first } : null;
}
const quality = (base, st, b, extra) => Math.min(0.95, Math.max(0, base + extra + (st === 'RETEST' ? 0.05 : st === 'BREAKOUT' && volOk(b, b.c.length - 1) ? 0.07 : 0)));
const stopAbove = (b, st, breakoutStop) => { const L = b.c.length - 1; return Math.max(st.name === 'BREAKOUT' ? breakoutStop : max(b.h.slice(st.first + 1)) + 0.4 * b.a[L], b.h[L] + 0.2 * b.a[L]); };

function doubleTop(b, peaks) {
  const L = b.c.length - 1, c = peaks.filter(p => p[0] >= L - 119 && p[0] <= L - 2);
  let best = null;
  c.forEach(([i1, p1], x) => c.slice(x + 1).forEach(([i2, p2]) => {
    const tol = Math.max(b.a[i2], 0.0025 * Math.abs(p1));
    if (i2 - i1 < 8 || i2 - i1 > 90 || Math.abs(p1 - p2) > tol) return;
    const top = Math.max(p1, p2), neck = Math.min(...b.l.slice(i1, i2 + 1)), depth = top - neck;
    if (depth < Math.max(4 * b.a[i2], 0.004 * Math.abs(top)) || max(b.h.slice(i2 + 1)) > top + 0.5 * tol) return;
    const st = stage(b, () => neck, i2);
    if (!st) return;
    const entry = b.c[L], q = quality(0.6, st.name, b, 0.1 * (1 - Math.abs(p1 - p2) / tol) + 0.08 * Math.min(depth / (5 * b.a[L]), 1));
    if (!best || q > best.quality) best = { pattern: 'DOUBLE_TOP', stage: st.name, entry, quality: q, stop: stopAbove(b, st, neck + Math.max(1.2 * b.a[L], 0.35 * depth)), target: entry - (neck - depth),
      lines: [['top 1', i1, p1, i1, p1], ['top 2', i2, p2, i2, p2], ['neckline', i1, neck, L + 3, neck]] };
  }));
  return best;
}
function headShoulders(b, peaks) {
  const L = b.c.length - 1, c = peaks.filter(p => p[0] >= L - 179 && p[0] <= L - 2);
  let best = null;
  for (let x = 0; x < c.length; x++) for (let y = x + 1; y < c.length; y++) for (let z = y + 1; z < c.length; z++) {
    const [il, left] = c[x], [ih, head] = c[y], [ir, right] = c[z];
    if (ih - il < 5 || ir - ih < 5 || ir - il > 160 || !(head > left && head > right)) continue;
    const low = (s, e) => { let m = s; for (let i = s + 1; i <= e; i++) if (b.l[i] < b.l[m]) m = i; return m; };
    const a = low(il, ih), d = low(ih, ir);
    if (a === d) continue;
    const slope = (b.l[d] - b.l[a]) / (d - a), neck = i => b.l[a] + slope * (i - a), height = head - neck(ih), ratio = (ih - il) / (ir - ih);
    if (height < Math.max(5 * b.a[L], 0.006 * Math.abs(head)) || head - Math.max(left, right) < 0.2 * height || Math.abs(left - right) > 0.3 * height) continue;
    if (ratio < 0.4 || ratio > 2.5 || Math.abs(b.l[d] - b.l[a]) > 0.5 * height || max(b.h.slice(ir + 1)) > right + 0.2 * height) continue;
    const st = stage(b, neck, ir);
    if (!st) continue;
    const entry = b.c[L], q = quality(0.62, st.name, b, 0.1 * (1 - Math.abs(left - right) / (0.3 * height)) + 0.08 * Math.min(height / (6 * b.a[L]), 1));
    if (!best || q > best.quality) best = { pattern: 'HEAD_SHOULDERS', stage: st.name, entry, quality: q, target: entry - (neck(L) - height),
      stop: stopAbove(b, st, Math.min(right + 0.3 * b.a[L], neck(L) + Math.max(1.5 * b.a[L], 0.4 * height))),
      lines: [['left shoulder', il, left, il, left], ['head', ih, head, ih, head], ['right shoulder', ir, right, ir, right], ['neckline', a, b.l[a], L + 3, neck(L + 3)]] };
  }
  return best;
}
// code: [bearish label, mirrored code, mirrored label]
const LABELS = { RES_TOUCH: ['Resistance trendline', 'SUP_TOUCH', 'Support trendline'], DOUBLE_TOP: ['Double top', 'DOUBLE_BOTTOM', 'Double bottom'],
  HEAD_SHOULDERS: ['Head and shoulders', 'INV_HEAD_SHOULDERS', 'Inverse head and shoulders'], RISING_WEDGE: ['Rising wedge', 'FALLING_WEDGE', 'Falling wedge'],
  DESC_TRIANGLE: ['Descending triangle', 'ASC_TRIANGLE', 'Ascending triangle'], SYM_TRIANGLE: ['Symmetrical triangle', 'SYM_TRIANGLE', 'Symmetrical triangle'],
  BEAR_FLAG: ['Bear flag', 'BULL_FLAG', 'Bull flag'], BEAR_PENNANT: ['Bear pennant', 'BULL_PENNANT', 'Bull pennant'] };
export function detectPatterns(k, { doji = false } = {}) {
  allowDoji = doji;
  k = k.slice(-300);
  if (k.length < 120) return [];
  const atr = ewm(tr(k), 1 / 14);
  // pandas leaves the first 13 values empty and the Python fills them with the mean of the rest
  const fill = sum(atr.slice(13)) / (atr.length - 13);
  const a = k.map((x, i) => Math.max(i < 13 ? fill : atr[i], 1e-9 * Math.abs(x.c))), tol = k.map((x, i) => Math.max(0.4 * a[i], 0.0008 * Math.abs(x.c))), out = [];
  for (const sgn of [1, -1]) {
    const col = f => k.map(f);
    const b = { o: col(x => sgn * x.o), h: col(x => sgn > 0 ? x.h : -x.l), l: col(x => sgn > 0 ? x.l : -x.h), c: col(x => sgn * x.c), v: col(x => x.v), a, tol };
    const ph = pivots(b.h, 4, higher), pl = pivots(b.l, 4, lower);
    for (const h of [trendTouch(b, ph, pl), doubleTop(b, ph), headShoulders(b, ph), converging(b, ph, pl), flag(b, ph, pl)]) {
      if (!h) continue;
      const long = sgn < 0, entry = sgn * h.entry;
      let stop = sgn * h.stop, r = Math.abs(entry - stop);
      if (r < 0.0025 * entry) { r = 0.0025 * entry; stop = long ? entry - r : entry + r; }
      if (r > 0.06 * entry || h.target < 1.5 * r) continue;
      const far = Math.min(h.target, 4 * r), near = Math.min(1.5 * r, 0.9 * far), dir = long ? 1 : -1;
      out.push({ pattern: long ? LABELS[h.pattern][1] : h.pattern, label: LABELS[h.pattern][long ? 2 : 0] + (h.pattern === 'RES_TOUCH' ? ` ${h.touches}${h.touches === 3 ? 'rd' : 'th'} touch` : ''), stage: h.stage, long, entry, stop, tp1: entry + dir * near, tp2: entry + dir * far, quality: h.quality,
        lines: h.lines.map(([name, x1, y1, x2, y2]) => ({ name, x1, y1: sgn * y1, x2, y2: sgn * y2 })) });
    }
  }
  return out.sort((x, y) => y.quality - x.quality);
}
