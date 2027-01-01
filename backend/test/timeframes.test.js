import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../signal.js';
// A steady rise: trending on every timeframe.
const k = Array.from({ length: 300 }, (_, i) => { const c = 100 + i * 0.2 + Math.sin(i / 3); return { o: c - 0.1, h: c + 0.3, l: c - 0.4, c, v: 100 + i % 9 }; });
test('nothing triggers when no timeframe is allowed', () => {
  const r = evaluate([k, k, k, k], k.at(-1).c, 0.55, { allowed: [] });
  assert.equal(r.direction, 'FLAT');
});
test('a signal only comes from an allowed timeframe', () => {
  for (const t of ['5m', '15m', '1h', '4h']) { const r = evaluate([k, k, k, k], k.at(-1).c, 0.55, { allowed: [t] }); if (r.direction !== 'FLAT') assert.equal(r.tf, t); }
});
