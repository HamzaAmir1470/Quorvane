import test from 'node:test';
import assert from 'node:assert/strict';
import { fuse } from '../fundamental.js';
import { record, ufr } from '../compliance.js';
import { open, use } from '../exchange.js';
test('Bitcoin trend vetoes the opposite side only', () => {
  const t = { direction: 'LONG', confidence: 0.8 };
  assert.equal(fuse(t, undefined, 0.55, -0.5).direction, 'FLAT');
  assert.equal(fuse(t, undefined, 0.55, 0.5).direction, 'LONG');
});
test('unfilled ratio needs a sample', () => {
  for (let i = 0; i < 9; i++) record(100, 0);
  assert.equal(ufr(), 0);
  record(100, 0);
  assert.equal(ufr(), 1);
});
test('live orders are refused unless enabled', async () => {
  delete process.env.LIVE_ENABLED; use('live');
  globalThis.fetch = async () => assert.fail('nothing may be sent');
  await assert.rejects(open({ symbol: 'BTCUSDT' }), /disabled/);
  use('demo');
});
