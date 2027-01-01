// Usage: npm run backtest -- --days 180 --symbols BTCUSDT,ETHUSDT,SOLUSDT
import { writeFile } from 'node:fs/promises';
import { evaluate, trendScore } from './signal.js';
import { fuse } from './fundamental.js';
import { features, gate, trail, train, predict, deflated, sharpe } from './algos.js';
const COST = 0.0007, TFS = ['5m', '15m', '1h', '4h'], DAY = 864e5;
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
async function history(path, from, to, time) {
  const out = [];
  while (from < to) {
    const r = await fetch(`https://fapi.binance.com${path}&startTime=${from}&endTime=${to}`);
    if (!r.ok) throw new Error(`Binance ${r.status}`);
    const rows = await r.json(); if (!rows.length) break;
    out.push(...rows); from = time(rows.at(-1)) + 1;
    await new Promise(done => setTimeout(done, 250));
  }
  return out;
}
const candles = async (s, tf, from, to) => (await history(`/fapi/v1/klines?symbol=${s}&interval=${tf}&limit=1500`, from, to, k => k[0])).map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], end: k[6] })).filter(x => x.end < to);
// Closed candles available at time t, at most 300 of them. Calls must move forward in time.
const view = rows => { let i = 0; return t => { while (i < rows.length && rows[i].end <= t) i++; return rows.slice(Math.max(0, i - 300), i); }; };

export function simulate(cfg, bars, signals, model) {
  let open = [], last = {}; const trades = [];
  const finish = (p, price) => { const r = p.banked + (price - p.entry) * p.dir * p.left / p.risk - COST * p.left * (p.entry + price) / p.risk; trades.push({ ...p.tag, r: r * p.mult, time: p.time }); open = open.filter(x => x !== p); };
  for (const b of bars) {
    for (const p of open.filter(p => p.symbol === b.symbol)) {
      const long = p.dir > 0;
      // If one candle touches both, the stop is assumed to fill first.
      if (long ? b.l <= p.stop : b.h >= p.stop) { finish(p, p.stop); continue; }
      if (long ? b.h >= p.tp2 : b.l <= p.tp2) { finish(p, p.tp2); continue; }
      if (p.left === 1 && (long ? b.h >= p.tp1 : b.l <= p.tp1)) { p.banked = ((p.tp1 - p.entry) * p.dir * 0.5 - COST * 0.5 * (p.entry + p.tp1)) / p.risk; p.left = 0.5; }
      if (cfg.use_trail) trail(p, b.c);
    }
    const sig = signals.get(b.symbol + b.end);
    if (!sig || open.length >= 5 || open.some(p => p.symbol === b.symbol) || b.end - (last[b.symbol] ?? 0) < 6e5) continue;
    const g = gate(cfg, sig, open, model);
    if (g.why) continue;
    last[b.symbol] = b.end;
    open.push({ symbol: b.symbol, side: sig.direction, dir: sig.direction === 'LONG' ? 1 : -1, entry: b.c, stop: sig.stop, tp1: sig.tp1, tp2: sig.tp2, risk: Math.abs(b.c - sig.stop), atr: sig.features.atr, mult: g.mult, left: 1, banked: 0, time: b.end,
      tag: { confidence: sig.confidence, trend: sig.features.trend * (sig.direction === 'LONG' ? 1 : -1), vol: sig.features.vol, pattern: sig.pattern } });
  }
  return trades;
}
export function stats(t) {
  let sum = 0, peak = 0, dd = 0;
  for (const x of t) { sum += x.r; peak = Math.max(peak, sum); dd = Math.max(dd, peak - sum); }
  return { trades: t.length, winRate: t.length ? +(100 * t.filter(x => x.r > 0).length / t.length).toFixed(1) : 0, avgR: t.length ? +(sum / t.length).toFixed(3) : 0, totalR: +sum.toFixed(1), maxDrawdownR: +dd.toFixed(1) };
}
async function main() {
  const days = +arg('days', 180), symbols = arg('symbols', 'BTCUSDT,ETHUSDT,SOLUSDT').split(','), to = Date.now(), start = to - days * DAY, from = start - 60 * DAY;
  const btc = [view(await candles('BTCUSDT', '1h', from, to)), view(await candles('BTCUSDT', '4h', from, to))], biasAt = new Map();
  const signals = new Map(), bars = [];
  for (const symbol of symbols) {
    console.log(`Loading ${symbol}...`);
    const data = []; for (const tf of TFS) data.push(await candles(symbol, tf, from, to));
    const funding = await history(`/fapi/v1/fundingRate?symbol=${symbol}&limit=1000`, from, to, x => x.fundingTime);
    const views = data.map(view); let f = 0;
    for (const bar of data[1].filter(x => x.end >= start)) {
      bars.push({ ...bar, symbol });
      const frames = views.map(v => v(bar.end));
      while (f < funding.length && funding[f].fundingTime <= bar.end) f++;
      const rates = funding.slice(Math.max(0, f - 48), f).map(x => +x.fundingRate);
      const tech = evaluate(frames, bar.c, 0.55, { funding: rates, fundingRate: rates.at(-1) ?? 0, strategyOnly: process.argv.includes('--strategy') });
      if (tech.direction === 'FLAT') continue;
      signals.set(symbol + bar.end, { ...tech, pattern: tech.lines ? 1 : 0, features: features(frames[2]) });
    }
  }
  // The Bitcoin veto, computed in time order.
  for (const key of [...signals.keys()].sort((a, b) => a.match(/\d+$/)[0] - b.match(/\d+$/)[0])) {
    const sig = signals.get(key), t = +key.match(/\d+$/)[0];
    if (!biasAt.has(t)) { const [h1, h4] = btc.map(v => v(t)); biasAt.set(t, h1.length < 210 || h4.length < 210 ? 0 : 0.4 * trendScore(h1) + 0.6 * trendScore(h4)); }
    const res = fuse(sig, undefined, 0.55, key.startsWith('BTCUSDT') ? 0 : biasAt.get(t));
    if (res.direction === 'FLAT' || res.confidence < 0.8) signals.delete(key); else sig.confidence = res.confidence;
  }
  bars.sort((a, b) => a.end - b.end);
  const split = start + (to - start) * 0.7, before = t => t.time < split, after = t => t.time >= split;
  const variants = { baseline: {}, volatility: { use_vol: true }, trend: { use_trend: true }, trailing: { use_trail: true }, correlation: { use_corr: true }, all: { use_vol: true, use_trend: true, use_trail: true, use_corr: true } };
  const runs = Object.fromEntries(Object.entries(variants).map(([k, c]) => [k, simulate(c, bars, signals)]));
  // The model learns from the first 70% and is judged only on the last 30%.
  const learn = runs.baseline.filter(before);
  let model = null;
  if (learn.length >= 100) {
    const w = train(learn), cut = learn.filter(t => t.r > 0).length / learn.length;
    model = { w, cut };
    runs.meta = simulate({ use_meta: true }, bars, signals, model);
  } else console.log(`Meta-model skipped: ${learn.length} training trades, 100 needed.`);
  const sharpes = Object.values(runs).map(t => sharpe(t.filter(after).map(x => x.r)));
  console.log('\nUnseen period (last 30%):');
  console.table(Object.fromEntries(Object.entries(runs).map(([k, t]) => [k, { ...stats(t.filter(after)), deflatedSharpe: deflated(t.filter(after).map(x => x.r), sharpes)?.toFixed(2) ?? 'n/a' }])));
  console.log('Total R in each quarter of the whole period:');
  console.table(Object.fromEntries(Object.entries(runs).map(([k, t]) => [k, [0, 1, 2, 3].map(q => stats(t.filter(x => Math.min(3, Math.floor(4 * (x.time - start) / (to - start))) === q)).totalR)])));
  if (model && stats(runs.meta.filter(after)).avgR > stats(runs.baseline.filter(after)).avgR) {
    await writeFile(new URL('./data/meta.json', import.meta.url), JSON.stringify(model));
    console.log('Meta-model beat the baseline on unseen data and was saved to data/meta.json.');
  }
}
if (process.argv[1]?.endsWith('backtest.js')) await main();
