import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPrice } from '../exchange.js';
import { fresh, cycle, snapshot } from '../engine.js';
test('a testnet price far from the signal is refused', () => {
  assert.throws(() => checkPrice(1611, 1572, 1560), /too far/);
  assert.doesNotThrow(() => checkPrice(1572.5, 1572, 1560));
});
test('a target touched between scans is taken, and win rate is a fraction', async () => {
  globalThis.fetch = async u => ({ ok: true, json: async () => String(u).includes('interval=1m') ? [[1, 100, 131, 99, 100]] : Array.from({ length: 300 }, (_, i) => [i, 100, 100, 100, 100, 1, i + 1]) });
  const s = fresh();
  s.positions = [{ id: 1, symbol: 'BTCUSDT', side: 'LONG', qty: 2, entry: 100, mark: 100, stop: 90, tp1: 115, tp: 130, risk: 20, leverage: 3, setup: 'x', opened: new Date(0).toISOString() }];
  await cycle(s);
  assert.equal(s.history[0].reason, 'target');
  assert.equal(snapshot(s).history.win_rate, 1);
});
