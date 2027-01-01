import test from 'node:test';
import assert from 'node:assert/strict';
import { structure, confirmation, placed, myStrategy } from '../strategy.js';
const wave = slope => Array.from({ length: 200 }, (_, i) => { const c = 100 + slope * i + 4 * Math.sin(i / 6); return { o: c, h: c + 0.3, l: c - 0.3, c, v: 1 }; });
test('swing structure names the trend', () => { assert.equal(structure(wave(0.1)), 'UP'); assert.equal(structure(wave(-0.1)), 'DOWN'); assert.equal(structure(wave(0)), 'SIDE'); });
test('confirmation candles', () => {
  const p = { o: 10, h: 10.5, l: 9.5, c: 10 };
  assert.equal(confirmation([p, { o: 10, h: 10.02, l: 9, c: 10.01 }], true), 'dragonfly doji');
  assert.equal(confirmation([p, { o: 10, h: 10.25, l: 9, c: 10.2 }], true), 'hammer');
  assert.equal(confirmation([p, { o: 10, h: 11, l: 9.9, c: 10.9 }], true), null);
});
test('a double top must be near the top of the chart', () => {
  const k = wave(0.1), p = x => ({ pattern: 'DOUBLE_TOP', long: false, lines: [{ x1: x, x2: x + 5 }] });
  assert.equal(placed(k, p(180)), true);
  assert.equal(placed(k.map((x, i) => i < 60 ? { ...x, h: 500 } : x), p(180)), false);
});
test('no signal without a setup', () => { const k = wave(0); k.push({ o: 100, h: 106, l: 100, c: 105.9, v: 1 }); assert.equal(myStrategy([['1h', k]], k), null); });
