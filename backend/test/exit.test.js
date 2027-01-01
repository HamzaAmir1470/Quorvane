import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, cycle } from '../engine.js';
const at = price => { globalThis.fetch = async () => ({ ok: true, json: async () => Array.from({ length: 300 }, (_, i) => [i, price, price, price, price, 1, i + 1]) }); };
test('half closes at TP1, the rest at TP2', async () => {
  const s = fresh();
  s.positions = [{ id: 1, symbol: 'BTCUSDT', side: 'LONG', qty: 2, entry: 100, mark: 100, stop: 90, tp1: 115, tp: 130, risk: 20, leverage: 3, setup: 'x', opened: '' }];
  at(115); await cycle(s);
  assert.equal(s.positions[0].qty, 1);
  at(130); await cycle(s);
  assert.equal(s.positions.length, 0);
  assert.equal(s.history[0].qty, 2);
  assert.ok(Math.abs(s.history[0].pnl - (s.wallet - 10000)) < 1e-9);
  assert.ok(s.history[0].pnl > 44 && s.history[0].pnl < 45);
});
