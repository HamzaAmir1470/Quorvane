import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSetup } from '../setups.js';
const base = (n = 300) => Array.from({ length: n }, (_, i) => { const c = 100 + 2 * Math.sin(i / 5); return { o: c, h: c + 0.3, l: c - 0.3, c, v: 100 + i % 7 }; });
const withLast = fn => { const k = base(); k[299] = fn(k[298].c); return k; };
test('breakout', () => assert.equal(detectSetup(withLast(p => ({ o: p, h: 110, l: p, c: 109.5, v: 500 })), true, '15m').name, 'BREAKOUT'));
test('breakdown', () => assert.equal(detectSetup(withLast(p => ({ o: p, h: p, l: 90, c: 90.5, v: 500 })), false, '1h').name, 'BREAKDOWN'));
test('breakout without a volume-confirmed close is rejected', () => {
  const k = withLast(p => ({ o: p, h: 110, l: p, c: 109.5, v: 100 }));
  assert.notEqual(detectSetup(k, true, '15m')?.name, 'BREAKOUT');
});
test('short history', () => assert.equal(detectSetup(base(60), true, '15m'), null));
