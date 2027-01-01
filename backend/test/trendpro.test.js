import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, decide, evaluateTrendPro, regimeAt, lastClosed, DEFAULTS } from '../quant/trendpro.js';
import { simulate } from '../research/sim.js';
import { report } from '../research/metrics.js';
import { aggregate } from '../research/data.js';
import { fresh, cycle, saneLevels } from '../engine.js';
import { fixTargets } from '../api/index.js';

// A steady uptrend with regular dips, as closed candles.
const series = (n, minutes, slope, from = Date.UTC(2025, 0, 1)) => Array.from({ length: n }, (_, i) => {
  const c = 100 * Math.exp(slope * i) * (1 + 0.01 * Math.sin(i / 5)), o = c * (1 - 0.001);
  return { t: from + i * minutes * 6e4, o, h: Math.max(o, c) * 1.002, l: Math.min(o, c) * 0.998, c, v: 100 + (i % 7) * 10, end: from + (i + 1) * minutes * 6e4 - 1 };
});
test('no trade without a 4h trend, and never against it', () => {
  const flat1 = series(400, 60, 0), flat4 = series(300, 240, 0);
  assert.equal(evaluateTrendPro(flat1, flat4).direction, 'FLAT');
  const up4 = series(300, 240, 0.004), f = prepare(series(400, 60, 0.001), up4);
  assert.equal(regimeAt(f, up4.length - 1), 1);
  for (let i = 260; i < 400; i++) assert.notEqual(decide(f, i).direction, 'SHORT');
});
test('every signal has a stop 1-3 ATR away and targets on the right side', () => {
  const h1 = series(1200, 60, 0.0008), h4 = aggregate({ t: Float64Array.from(h1, x => x.t), o: Float64Array.from(h1, x => x.o), h: Float64Array.from(h1, x => x.h), l: Float64Array.from(h1, x => x.l), c: Float64Array.from(h1, x => x.c), v: Float64Array.from(h1, x => x.v) }, 240);
  const f = prepare(h1, h4); let n = 0;
  for (let i = 260; i < h1.length; i++) {
    const s = decide(f, i); if (s.direction === 'FLAT') continue; n++;
    const d = Math.abs(s.entry - s.stop) / s.atr;
    assert.ok(d >= DEFAULTS.stopMin - 1e-9 && d <= DEFAULTS.stopMax + 1e-9);
    assert.ok(s.direction === 'LONG' ? s.stop < s.entry && s.tp1 > s.entry && s.tp2 > s.tp1 : s.stop > s.entry && s.tp1 < s.entry);
  }
  assert.ok(n > 0, 'expected some signals in a trending series');
});
test('crowded funding and a Bitcoin downtrend block longs', () => {
  const h1 = series(1200, 60, 0.0008), h4 = series(400, 240, 0.003), f = prepare(h1, h4);
  const i = [...Array(h1.length).keys()].find(i => i > 260 && decide(f, i).direction === 'LONG');
  assert.ok(i);
  assert.match(decide(f, i, { funding: 0.001 }).note, /crowded/);
  assert.match(decide(f, i, { btc: -1 }).note, /Bitcoin/);
});
test('lastClosed finds the newest candle closed by a time', () => assert.equal(lastClosed(Float64Array.from([10, 20, 30]), 25), 1));

const m5 = rows => ({ t: Float64Array.from(rows, r => r[0]), o: Float64Array.from(rows, r => r[1]), h: Float64Array.from(rows, r => r[2]), l: Float64Array.from(rows, r => r[3]), c: Float64Array.from(rows, r => r[4]) });
test('simulator: stop loses about 1R plus costs, half at TP1 then break-even', () => {
  const t0 = 36e5 * 1000, sig = { t: t0, direction: 'LONG', stop: 98, tp1: 103, tp2: 110, atr: 1, exits: { trail: 3, breakeven: true, maxHoldMs: 72 * 36e5 }, setup: 'x', confidence: 0.8 };
  const lose = simulate({ A: { b5: m5([[t0, 100, 100.5, 99.5, 100], [t0 + 3e5, 100, 100, 97, 97.5]]), funding: [] } }, { A: [sig] });
  assert.equal(lose.trades.length, 1); assert.ok(lose.trades[0].r < -1 && lose.trades[0].r > -1.15);
  const win = simulate({ A: { b5: m5([[t0, 100, 100.5, 99.5, 100], [t0 + 3e5, 100, 103.5, 100, 103], [t0 + 6e5, 103, 103, 99, 99.5]]), funding: [] } }, { A: [sig] });
  const t = win.trades[0];
  assert.equal(t.reason, 'trailing stop'); assert.ok(t.r > 0.6 && t.r < 0.8, `r=${t.r}`);
});
test('simulator: funding is paid by longs when the rate is positive', () => {
  const t0 = 288e5 * 100, sig = { t: t0, direction: 'LONG', stop: 98, tp1: 150, tp2: 160, atr: 1, setup: 'x' };
  const rows = Array.from({ length: 10 }, (_, i) => [t0 + i * 3e5, 100, 100.2, 99.8, 100]);
  const r = simulate({ A: { b5: m5(rows), funding: [{ t: t0 + 3e5, rate: 0.001 }] } }, { A: [sig] });
  assert.ok(r.trades[0].funding > 0);
});
test('simulator: daily loss limit blocks new entries that day', () => {
  const t0 = 864e5 * 500, mk = (k, a, b) => [t0 + k * 3e5, a, Math.max(a, b), Math.min(a, b) * 0.999, b];
  const rows = [mk(0, 100, 100), mk(1, 100, 90), mk(2, 90, 90), mk(3, 90, 90)];
  const big = { t: t0, direction: 'LONG', stop: 95, tp1: 200, tp2: 300, atr: 1, setup: 'x' }, next = { ...big, t: t0 + 9e5, stop: 85 };
  const r = simulate({ A: { b5: m5(rows), funding: [] } }, { A: [big, next] }, { riskPct: 2, dailyLoss: 1 });
  assert.equal(r.trades.length, 1); assert.equal(r.skipped['daily loss limit'], 1);
  assert.ok(report(r).trades === 1);
});
test('engine: Trend Pro paper trade banks half, moves to break-even, then trails', async () => {
  const s = fresh();
  s.positions = [{ id: 1, symbol: 'BTCUSDT', side: 'LONG', qty: 2, entry: 100, mark: 100, stop: 98, tp1: 103, tp: 110, risk: 4, leverage: 3, setup: 'TP_PULLBACK', opened: new Date().toISOString(), atr: 1, exits: { trail: 3, breakeven: true, maxHoldMs: 72 * 36e5 }, best: 100 }];
  const at = price => { globalThis.fetch = async () => ({ ok: true, json: async () => Array.from({ length: 300 }, (_, i) => [i, price, price, price, price, 1, i + 1]) }); };
  at(104); await cycle(s);
  const p = s.positions[0];
  assert.equal(p.qty, 1); assert.ok(p.stop >= 101 - 1e-9, `stop ${p.stop}`);
  at(108); await cycle(s); assert.ok(Math.abs(s.positions[0].stop - 105) < 1e-9);
  at(104.5); await cycle(s);
  assert.equal(s.positions.length, 0); assert.equal(s.history[0].reason, 'trailing stop'); assert.ok(s.history[0].pnl > 0);
});
import { prepareSwing, decideSwing, SWING, targets, MAX_FALL } from '../quant/trendpro.js';
import { windowAt } from '../research/data.js';
test('Trend Swing: breakout in the 4h trend, 2.5 ATR stop, half off at 3R, the rest at 6R or the trail', () => {
  const h4 = series(600, 240, 0.002), f = prepareSwing(h4); let n = 0;
  for (let j = 211; j < h4.length; j++) {
    const s = decideSwing(f, j); if (s.direction === 'FLAT') continue; n++;
    const r = s.entry - s.stop;
    assert.equal(s.direction, 'LONG'); assert.ok(s.exits.trailFromStart); assert.ok(s.exits.breakeven);
    assert.ok(Math.abs(r / s.atr - SWING.stopAtr) < 1e-9);
    assert.ok(Math.abs((s.tp1 - s.entry) / r - 3) < 1e-9); assert.ok(Math.abs((s.tp2 - s.entry) / r - 6) < 1e-9);
  }
  assert.ok(n > 0);
});
test('targets are never past zero and always in order', () => {
  // The case from the Command page: a short on MONUSDT with a stop 13.7% away used to get a negative 8R target.
  const t = targets(0.008464, -1, 0.009621 - 0.008464, 3, 6);
  assert.ok(t.tp1 > 0 && t.tp2 > 0); assert.ok(t.tp2 < t.tp1 && t.tp1 < 0.008464);
  assert.ok(Math.abs(t.tp2 - 0.008464 * (1 - MAX_FALL)) < 1e-12, 'pulled in to a 60% fall');
  const ok = saneLevels('SHORT', 0.1343, 0.1472, null, 0.03155);
  assert.ok(ok.tp1 > 0 && ok.tp1 < 0.1343, 'a missing first target is filled'); assert.ok(ok.tp2 >= 0.1343 * 0.4 - 1e-12 && ok.tp2 < ok.tp1);
  assert.equal(saneLevels('LONG', 100, 101, 110, 120), null, 'a stop on the wrong side drops the signal');
  assert.deepEqual(saneLevels('LONG', 100, 95, 107.5, 115), { stop: 95, tp1: 107.5, tp2: 115 }, 'good levels are kept');
  assert.deepEqual(saneLevels('LONG', 100, 95, 115, 110), { stop: 95, tp1: 115, tp2: 120 }, 'out-of-order targets are put in order');
});
test('saved positions with a target past zero are repaired, and paper Trend Swing trades get the 3R first target', () => {
  const s = { positions: [
    { symbol: 'MONUSDT', side: 'SHORT', qty: 65766.98, entry: 0.008464, risk: 65766.98 * 0.001157, tp1: null, tp: -0.0007941, strategy: 'trend_swing', exits: { trail: 3, trailFromStart: true } },
    { symbol: 'ETHUSDT', side: 'SHORT', qty: 1, entry: 2000, risk: 100, tp1: null, tp: 1200, strategy: 'trend_swing', demo: true },
  ] };
  fixTargets(s);
  const [mon, eth] = s.positions;
  assert.ok(mon.tp1 > 0 && mon.tp > 0 && mon.tp < mon.tp1 && mon.tp1 < mon.entry); assert.ok(mon.exits.breakeven);
  assert.equal(eth.tp1, null, 'testnet positions keep their exchange orders'); assert.equal(eth.tp, 1200);
  const again = structuredClone(s); fixTargets(again); assert.deepEqual(again, s, 'runs once');
});
test('windowAt gives the same candles in any call order', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ end: i * 10 })), w = windowAt(rows, 5);
  assert.deepEqual(w(300).map(r => r.end), [260, 270, 280, 290, 300]);
  assert.deepEqual(w(100).map(r => r.end), [60, 70, 80, 90, 100]);
});
test('engine: Trend Swing paper trade trails from the first candle', async () => {
  const s = fresh();
  s.settings.strategy = 'trend_swing';
  s.positions = [{ id: 1, symbol: 'BTCUSDT', side: 'LONG', qty: 1, entry: 100, mark: 100, stop: 95, tp1: null, tp: 140, risk: 5, leverage: 3, setup: 'SWING_BREAKOUT', opened: new Date().toISOString(), atr: 2, exits: { trail: 3, trailFromStart: true }, best: 100 }];
  const at = price => { globalThis.fetch = async () => ({ ok: true, json: async () => Array.from({ length: 300 }, (_, i) => [i, price, price, price, price, 1, i + 1]) }); };
  at(110); await cycle(s); assert.ok(Math.abs(s.positions[0].stop - 104) < 1e-9);
  at(103); await cycle(s); assert.equal(s.positions.length, 0); assert.equal(s.history[0].reason, 'trailing stop');
});
import { snapshot } from '../engine.js';
test('only the active strategy\'s signals are shown, plus signals of open trades', () => {
  const s = fresh(), ts = new Date().toISOString();
  s.settings.strategy = 'pattern';
  s.signals = [{ id: 1, ts, strategy: 'pattern', action: 'signal only' }, { id: 2, ts, strategy: 'trend_swing', action: 'signal only' }, { id: 3, ts, strategy: 'trend_swing', action: 'paper trade' }, { id: 4, ts, action: 'signal only' }];
  s.positions = [{ id: 3, symbol: 'X', side: 'LONG', qty: 1, entry: 1, mark: 1, stop: 0.9, tp: 1.2, risk: 0.1, leverage: 1, opened: ts }];
  assert.deepEqual(snapshot(s).signals.map(x => x.id).sort(), [1, 3]);
});
