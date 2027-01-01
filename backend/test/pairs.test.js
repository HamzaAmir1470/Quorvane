import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../settings.js';
import { universe } from '../market.js';
test('TradingView .P names are accepted', () => {
  const v = { symbols: 'btcusdt.p, ETHUSDT.P' };
  assert.deepEqual(validate(v), {});
  assert.equal(v.symbols, 'BTCUSDT,ETHUSDT');
});
test('scan takes 100 pairs that the exchange lists', async () => {
  const names = Array.from({ length: 150 }, (_, i) => `C${i}USDT`);
  globalThis.fetch = async u => ({ ok: true, json: async () => String(u).includes('exchangeInfo') ? { symbols: names.map(symbol => ({ symbol, status: 'TRADING', contractType: 'PERPETUAL', quoteAsset: 'USDT' })) } : names.map((symbol, i) => ({ symbol, quoteVolume: String(1e9 - i) })) });
  const got = await universe(100, new Set(names.slice(10)));
  assert.equal(got.length, 100);
  assert.ok(!got.includes('C0USDT'));
});
