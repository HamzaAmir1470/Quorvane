import test from 'node:test';
import assert from 'node:assert/strict';
import { open, run } from '../exchange.js';
const keys = { demo: { key: 'x', secret: 'x' } };
function stub(failExits) {
  const sent = [];
  globalThis.fetch = async (url, { method }) => {
    const u = new URL(url); assert.equal(u.host, 'testnet.binancefuture.com');
    sent.push(`${method} ${u.pathname} ${u.searchParams.get('reduceOnly') ?? ''}`.trim());
    const body = u.pathname.endsWith('exchangeInfo') ? { symbols: [{ symbol: 'BTCUSDT', filters: [{ filterType: 'MARKET_LOT_SIZE', stepSize: '0.001', minQty: '0.001' }, { filterType: 'PRICE_FILTER', tickSize: '0.10' }] }] } : u.pathname.endsWith('positionRisk') ? [] : { avgPrice: '100' };
    return { ok: !(failExits && u.pathname.endsWith('algoOrder')), json: async () => body };
  };
  return sent;
}
const order = { symbol: 'BTCUSDT', side: 'LONG', qty: 1.23456, price: 100, stop: 90, target: 130, leverage: 3 };
test('entry gets a stop and a target', async () => {
  const sent = stub(false);
  assert.equal((await run(keys, () => open(order))).qty, 1.234);
  assert.equal(sent.filter(x => x.includes('algoOrder')).length, 2);
});
test('failed stop closes the position', async () => {
  const sent = stub(true);
  await assert.rejects(run(keys, () => open(order)), /position closed/);
  assert.ok(sent.includes('POST /fapi/v1/order true'));
});
