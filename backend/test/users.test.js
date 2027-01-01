import test from 'node:test';
import assert from 'node:assert/strict';
import { seal, unseal } from '../vault.js';
import { run, hasKeys } from '../exchange.js';
process.env.KEY_SECRET = 'k'.repeat(40);
test('secrets are encrypted', () => { const s = seal('abc'); assert.ok(!s.includes('abc')); assert.equal(unseal(s), 'abc'); });
test('one user never sees another user’s keys', async () => {
  const wait = () => new Promise(r => setTimeout(r, 5));
  const [a, b] = await Promise.all([run({ demo: { key: '1', secret: '1' } }, async () => { await wait(); return hasKeys(); }), run({}, async () => { await wait(); return hasKeys(); })]);
  assert.deepEqual([a, b], [true, false]);
});
