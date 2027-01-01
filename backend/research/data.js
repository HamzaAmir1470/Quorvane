// Loads Binance USDT-M history saved by scripts/fetch-history.mjs (5m candles + funding, gzipped CSV)
// and builds higher timeframes from the 5m candles, so every timeframe comes from one consistent source.
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
const M5 = 3e5;

async function csv(path) {
  const text = gunzipSync(await readFile(path)).toString('utf8').trim().split('\n');
  const head = text[0].split(','), rows = text.slice(1);
  return { head, rows: rows.map(r => r.split(',').map(Number)) };
}
export async function symbolsIn(dir) {
  return (await readdir(dir)).filter(f => f.endsWith('-5m.csv.gz')).map(f => f.replace('-5m.csv.gz', '')).sort();
}
// 5m candles as typed arrays, sorted, duplicates removed.
export async function load5m(dir, symbol) {
  const { rows } = await csv(join(dir, `${symbol}-5m.csv.gz`));
  rows.sort((a, b) => a[0] - b[0]);
  const keep = rows.filter((r, i) => !i || r[0] !== rows[i - 1][0]);
  const n = keep.length, out = { t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n) };
  keep.forEach((r, i) => { out.t[i] = r[0]; out.o[i] = r[1]; out.h[i] = r[2]; out.l[i] = r[3]; out.c[i] = r[4]; out.v[i] = r[5]; });
  return out;
}
export async function loadFunding(dir, symbol) {
  try { return (await csv(join(dir, `${symbol}-funding.csv.gz`))).rows.map(([t, rate]) => ({ t, rate })).sort((a, b) => a.t - b.t); }
  catch { return []; }
}
// Candles of `minutes` built from 5m candles. end = open + interval - 1, like Binance close_time.
export function aggregate(b, minutes) {
  const span = minutes * 6e4, out = [];
  let cur = null;
  for (let i = 0; i < b.t.length; i++) {
    const start = Math.floor(b.t[i] / span) * span;
    if (!cur || cur.t !== start) { if (cur) out.push(cur); cur = { t: start, o: b.o[i], h: b.h[i], l: b.l[i], c: b.c[i], v: b.v[i], end: start + span - 1 }; }
    else { cur.h = Math.max(cur.h, b.h[i]); cur.l = Math.min(cur.l, b.l[i]); cur.c = b.c[i]; cur.v += b.v[i]; }
  }
  if (cur && b.t.at(-1) + M5 - 1 >= cur.end) out.push(cur);   // drop an unfinished last candle
  return out;
}
export const fiveMinObjects = b => Array.from(b.t, (t, i) => ({ t, o: b.o[i], h: b.h[i], l: b.l[i], c: b.c[i], v: b.v[i], end: t + M5 - 1 }));
// Closed candles at time t, at most `keep` of them. Calls must move forward in time.
export const window = (rows, keep = 300) => { let i = 0; return t => { while (i < rows.length && rows[i].end <= t) i++; return rows.slice(Math.max(0, i - keep), i); }; };
// Same as window(), but any call order is safe (binary search), so it can be shared between symbols and strategies.
export const windowAt = (rows, keep = 300) => t => {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].end <= t) lo = m + 1; else hi = m; }
  return rows.slice(Math.max(0, lo - keep), lo);
};
