import test from 'node:test';
import assert from 'node:assert/strict';
import { gate, trail, train, predict, deflated } from '../algos.js';
import { simulate } from '../backtest.js';
const sig = { direction: 'LONG', confidence: 0.8, pattern: 0, stop: 90, tp1: 115, tp2: 130, features: { trend: -0.5, vol: 2, atr: 3 } };
test('rules do nothing when switched off', () => assert.deepEqual(gate({}, sig, []), { why: '', mult: 1 }));
test('rules act when switched on', () => {
  assert.equal(gate({ use_vol: true }, sig, []).mult, 0.5);
  assert.match(gate({ use_trend: true }, sig, []).why, /trend/);
  assert.match(gate({ use_corr: true }, sig, [{ side: 'LONG' }, { side: 'LONG' }]).why, /two/);
});
test('trailing stop only tightens', () => { const p = { side: 'LONG', stop: 90, atr: 3 }; trail(p, 110); trail(p, 95); assert.equal(p.stop, 101); });
test('model learns a simple split', () => {
  const t = Array.from({ length: 200 }, (_, i) => ({ confidence: 0.8, trend: i % 2 ? 1 : -1, vol: 1, pattern: 0, r: i % 2 ? 1 : -1 }));
  const w = train(t); assert.ok(predict(w, t[1]) > 0.7 && predict(w, t[0]) < 0.3);
});
test('deflated Sharpe is a probability', () => { const d = deflated(Array.from({ length: 60 }, (_, i) => i % 3 ? 1 : -1), [0.1, 0.3]); assert.ok(d >= 0 && d <= 1); });
test('a stop loses slightly more than 1R after costs', () => {
  const bars = [{ symbol: 'A', end: 1e6, h: 101, l: 99, c: 100 }, { symbol: 'A', end: 2e6, h: 100, l: 89, c: 90 }];
  const [t] = simulate({}, bars, new Map([['A1000000', sig]]));
  assert.ok(t.r < -1 && t.r > -1.1);
});
