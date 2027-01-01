// Quorvane research backtest.
//   node research/run.js --data ./history                 Trend Pro, its parameter grid, walk-forward, benchmark
//   node research/run.js --data ./history --legacy        also the original confluence and pattern strategies (slow)
// Writes data/backtest-report.json, which the app shows on the Backtest page.
import { writeFile, mkdir } from 'node:fs/promises';
import { symbolsIn, load5m, loadFunding, aggregate, fiveMinObjects } from './data.js';
import { trendProSignals, legacySignals, swingSignals, btcBiasSeries, cooldown } from './signals.js';
import { readFile } from 'node:fs/promises';
import { simulate, LIMITS, COSTS } from './sim.js';
import { report, groupBy, monthly, monteCarlo, daily } from './metrics.js';
import { deflated, sharpe } from '../algos.js';
import { DEFAULTS, SWING } from '../quant/trendpro.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const flag = k => process.argv.includes(`--${k}`);
const DAY = 864e5, WARMUP = 60 * DAY;
const log = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);

export async function research({ dir, legacy = false, symbols: only, out, cache }) {
  const symbols = only ?? await symbolsIn(dir);
  if (!symbols.length) throw new Error(`No *-5m.csv.gz files in ${dir}`);
  const market = {}, tf = {};
  for (const s of symbols) {
    const b5 = await load5m(dir, s), funding = await loadFunding(dir, s);
    market[s] = { b5, funding };
    tf[s] = { '1h': aggregate(b5, 60), '4h': aggregate(b5, 240) };
    log(`${s}: ${b5.t.length} 5m candles, ${funding.length} funding rates, ${new Date(b5.t[0]).toISOString().slice(0, 10)} to ${new Date(b5.t.at(-1)).toISOString().slice(0, 10)}`);
  }
  const start = Math.max(...symbols.map(s => market[s].b5.t[0])) + WARMUP, end = Math.min(...symbols.map(s => market[s].b5.t.at(-1)));
  const btc = tf.BTCUSDT, bias = btc ? btcBiasSeries(btc['1h'], btc['4h']) : () => 0;
  const runs = {}, notes = [], sigsOf = {};
  const sim = (sigs, limits, costs) => simulate(market, sigs, limits, costs);
  const per = make => Object.fromEntries(symbols.map(s => [s, make(s)]));
  const btc4 = s => btc?.['4h'] ?? tf[s]['4h'];

  // 1. The two trend strategies: fixed defaults, plus a small grid around each, used only for robustness and walk-forward.
  const FAMILIES = {
    trend_swing: { name: 'Trend Swing (4h)', base: SWING, grid: [20, 30, 45].flatMap(breakout => [2.5, 3, 4].map(trail => ({ ...SWING, breakout, trail }))),
      key: p => `Swing: ${p.breakout}-candle breakout, trail ${p.trail} ATR`, signals: p => per(s => swingSignals({ symbol: s, h4: tf[s]['4h'], funding: market[s].funding, btc4h: btc4(s), bias, from: start, params: p })) },
    trend_pro: { name: 'Trend Pro (1h)', base: DEFAULTS, grid: [2, 3, 4].flatMap(trail => [24, 48, 96].map(breakoutBars => ({ ...DEFAULTS, trail, breakoutBars }))),
      key: p => `Pro: ${p.breakoutBars}h breakout, trail ${p.trail} ATR`, signals: p => per(s => trendProSignals({ symbol: s, h1: tf[s]['1h'], h4: tf[s]['4h'], funding: market[s].funding, btc4h: btc4(s), bias, from: start, params: p })) },
  };
  const stress = {};
  for (const [id, fam] of Object.entries(FAMILIES)) {
    fam.keys = fam.grid.map(fam.key); fam.mainKey = fam.key(fam.base);
    for (const p of fam.grid) { const k = fam.key(p); sigsOf[k] = fam.signals(p); runs[k] = sim(sigsOf[k]); log(`${k}: ${runs[k].trades.length} trades`); }
    const sg = sigsOf[fam.mainKey];
    stress[`${fam.name}: double fees and slippage`] = report(sim(sg, {}, { fee: 2 * COSTS.fee, slip: 2 * COSTS.slip, stopSlip: 2 * COSTS.stopSlip }));
    stress[`${fam.name}: 8% drawdown kill switch on`] = report(sim(sg, { maxDrawdown: 8 }));
    stress[`${fam.name}: 0.5% risk per trade`] = report(sim(sg, { riskPct: 0.5 }));
    stress[`${fam.name}: no fees, slippage or funding`] = report(sim(sg, {}, { fee: 0, slip: 0, stopSlip: 0 }));
  }

  // 2. The original strategies, decided every 15 minutes like the engine. Signals can be cached between runs (--cache file).
  const LEGACY = { confluence: ['Original confluence', false], pattern: ['My patterns', true] };
  const OLD_NAMES = { 'My patterns': 'Original pattern strategy' };   // cache files written before the rename
  const cached = cache ? await readFile(cache, 'utf8').then(JSON.parse).catch(() => ({})) : {};
  if (legacy) {
    for (const [name, strategyOnly] of Object.values(LEGACY)) {
      cached[name] ??= cached[OLD_NAMES[name]];
      if (cached[name]) { runs[name] = sim(cached[name]); log(`${name}: ${runs[name].trades.length} trades (cached signals)`); continue; }
      const sigs = {};
      for (const s of symbols) {
        const frames = { '5m': fiveMinObjects(market[s].b5), '15m': aggregate(market[s].b5, 15), ...tf[s] };
        sigs[s] = cooldown(legacySignals({ symbol: s, frames, funding: market[s].funding, bias, from: start, to: end, strategyOnly, progress: (n, total) => log(`${name} ${s}: ${n}/${total}`) }));
      }
      runs[name] = sim(sigs); cached[name] = sigs;
      if (cache) await writeFile(cache, JSON.stringify(cached));
      log(`${name}: ${runs[name].trades.length} trades`);
    }
  } else notes.push('The original strategies were not run in this report (use --legacy).');

  // 3. Walk-forward per family: every 90 days, pick the grid setting with the best Sharpe over the previous 180 days, trade it for 90 days.
  const walkForward = {};
  for (const [id, fam] of Object.entries(FAMILIES)) {
    const folds = [], wf = [];
    for (let a = start + 180 * DAY; a + 30 * DAY <= end; a += 90 * DAY) {
      const b = Math.min(end, a + 90 * DAY);
      const scored = fam.keys.map(k => ({ k, s: report(runs[k], a - 180 * DAY, a) })).filter(x => x.s.trades >= 10).sort((x, y) => (y.s.sharpe ?? -9) - (x.s.sharpe ?? -9));
      const pick = scored[0]?.k ?? fam.mainKey, test = report(runs[pick], a, b);
      folds.push({ train: [new Date(a - 180 * DAY).toISOString().slice(0, 10), new Date(a).toISOString().slice(0, 10)], test: [test.from, test.to], picked: pick, testReturnPct: test.returnPct, testTrades: test.trades, testMaxDrawdownPct: test.maxDrawdownPct });
      wf.push(...daily(runs[pick].curve.filter(([t]) => t > a && t <= b), runs[pick].curve.filter(([t]) => t <= a).at(-1)?.[1] ?? LIMITS.equity).map(d => d.r));
    }
    let eq = 1, peak = 1, dd = 0; for (const r of wf) { eq *= 1 + r; peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak); }
    walkForward[id] = { name: fam.name, folds, returnPct: +(100 * (eq - 1)).toFixed(2), maxDrawdownPct: +(100 * dd).toFixed(2), sharpe: +(sharpe(wf) * Math.sqrt(365)).toFixed(2), days: wf.length };
  }

  // 4. Benchmark: holding Bitcoin over the same period (no leverage).
  const bb = market.BTCUSDT?.b5; let benchmark = null;
  if (bb) {
    const i0 = bb.t.findIndex(t => t >= start), p0 = bb.o[i0]; let pk = p0, mdd = 0;
    for (let i = i0; i < bb.t.length; i++) { pk = Math.max(pk, bb.c[i]); mdd = Math.max(mdd, 1 - bb.c[i] / pk); }
    benchmark = { name: 'Buy and hold BTC', returnPct: +(100 * (bb.c.at(-1) / p0 - 1)).toFixed(2), maxDrawdownPct: +(100 * mdd).toFixed(2) };
  }

  // 5. Deflated Sharpe across every variant tried, so picking the best one is not mistaken for skill.
  const dailySharpes = Object.values(runs).map(r => sharpe(daily(r.curve, r.startEquity).map(d => d.r)));
  const split = start + 0.6 * (end - start);
  const summarize = (r, name) => ({
    name, full: report(r), inSample: report(r, start, split), outOfSample: report(r, split, end + 1),
    byYear: Object.fromEntries([...new Set(r.trades.map(t => new Date(t.opened).getUTCFullYear()))].map(y => [y, report(r, Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1))])),
    bySymbol: groupBy(r.trades, t => t.symbol), bySide: groupBy(r.trades, t => t.side), bySetup: groupBy(r.trades, t => t.setup), byExit: groupBy(r.trades, t => t.reason),
    monthly: monthly(r), monteCarlo: monteCarlo(r), skipped: r.skipped,
    deflatedSharpe: (() => { const d = deflated(daily(r.curve, r.startEquity).map(x => x.r), dailySharpes); return d == null ? null : +d.toFixed(2); })(),
    curve: r.curve.filter((_, i) => i % 24 === 0).map(([t, e]) => [t, +e.toFixed(2)]),
    recentTrades: r.trades.slice(-40).map(t => ({ ...t, pnl: +t.pnl.toFixed(2), r: +t.r.toFixed(2), fees: +t.fees.toFixed(2), funding: +t.funding.toFixed(2) })),
  });
  const strategies = Object.fromEntries([
    ...Object.entries(FAMILIES).map(([id, fam]) => [id, summarize(runs[fam.mainKey], fam.name)]),
    ...Object.entries(LEGACY).filter(([, [name]]) => runs[name]).map(([id, [name]]) => [id, summarize(runs[name], name)]),
  ]);
  const primary = 'trend_swing';
  const result = {
    generated: new Date().toISOString(), symbols, period: { from: new Date(start).toISOString().slice(0, 10), to: new Date(end).toISOString().slice(0, 10), splitAt: new Date(split).toISOString().slice(0, 10) },
    assumptions: { ...LIMITS, ...COSTS, entry: 'next 5m open after a closed decision candle', fills: 'stop first when a candle touches both', funding: 'real 8h funding payments', sizing: 'risk % x engine confidence size factor' },
    primary, main: strategies[primary], strategies,
    variants: Object.fromEntries(Object.values(FAMILIES).flatMap(fam => fam.keys.map(k => [k, { family: fam.name, isDefault: k === fam.mainKey, full: report(runs[k]), outOfSample: report(runs[k], split, end + 1) }]))),
    stress, walkForward, benchmark, notes, variantsTried: Object.keys(runs).length,
  };
  if (out) { await mkdir(new URL('../data/', import.meta.url), { recursive: true }); await writeFile(out, JSON.stringify(result)); log(`Saved ${out}`); }
  return result;
}

if (process.argv[1]?.endsWith('run.js')) {
  const r = await research({ dir: arg('data', './history'), legacy: flag('legacy'), cache: arg('cache'), symbols: arg('symbols')?.split(','), out: arg('out', new URL('../data/backtest-report.json', import.meta.url)) });
  const row = (n, x) => ({ strategy: n, trades: x.trades, 'win %': x.winRatePct, PF: x.profitFactor, 'avg R': x.avgR, 'return %': x.returnPct, 'max DD %': x.maxDrawdownPct, sharpe: x.sharpe });
  console.table(Object.values(r.strategies).flatMap(v => [row(v.name + ' full', v.full), row('  in-sample', v.inSample), row('  out-of-sample', v.outOfSample)]));
  for (const w of Object.values(r.walkForward)) console.log(`Walk-forward ${w.name}:`, w.returnPct, '% return,', w.maxDrawdownPct, '% max DD, Sharpe', w.sharpe);
  console.log('Benchmark:', r.benchmark);
}
