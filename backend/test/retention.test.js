import test from 'node:test';
import assert from 'node:assert/strict';
import { prune } from '../retention.js';
import { detectChannels } from '../channels.js';
test('old untraded signals are deleted and old traded ones archived', () => {
  const s = { signals: [{ id: 3, ts: '2026-12-26T06:00:00Z', action: 'signal only' }, { id: 2, ts: '2026-12-25T06:00:00Z', action: 'paper trade', candles: [1] }, { id: 1, ts: '2026-12-25T05:00:00Z', action: 'signal only' }] };
  prune(s, Date.parse('2026-12-26T07:00:00Z'));
  assert.deepEqual(s.signals.map(x => x.id), [3]);
  assert.deepEqual(s.archive.map(x => x.id), [2]);
});
test('more than 30 signals are kept for today', () => {
  const s = { signals: Array.from({ length: 90 }, (_, i) => ({ id: i, ts: new Date().toISOString(), action: 'signal only', candles: [1] })) };
  prune(s);
  assert.equal(s.signals.length, 90);
});
test('a breakout from a rising channel is found', () => {
  const k = Array.from({ length: 200 }, (_, i) => { const c = 100 + i * 0.1 + 4 * Math.sin(i / 6); return { o: c - 0.1, h: c + 0.3, l: c - 0.3, c, v: 1 }; });
  k.push({ o: 122, h: 130, l: 122, c: 129.5, v: 5 });
  const [p] = detectChannels(k);
  assert.equal(p.long, true);
  assert.equal(p.stage, 'BREAKOUT');
});
