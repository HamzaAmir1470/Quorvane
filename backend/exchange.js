// Binance Futures. 'demo' is the testnet; 'live' is real money and needs LIVE_ENABLED=true.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac } from 'node:crypto';
const BASES = { demo: 'https://testnet.binancefuture.com', live: 'https://fapi.binance.com' };
// Each request and each user's cycle gets its own context, so one user's keys are never used for another.
const context = new AsyncLocalStorage(), fallback = { mode: 'demo' };
const current = () => context.getStore() ?? fallback;
export const run = (keys, fn) => context.run({ mode: 'demo', keys }, fn);
export const use = m => { current().mode = m === 'live' ? 'live' : 'demo'; };
export const liveEnabled = () => process.env.LIVE_ENABLED === 'true';
const env = (m, k) => current().keys?.[m]?.[k.toLowerCase()];
export const hasKeys = (m = 'demo') => !!(env(m, 'KEY') && env(m, 'SECRET'));
export const balance = async () => { const b = (await call('GET', '/fapi/v2/balance')).find(x => x.asset === 'USDT'); if (!b) throw new Error('no USDT balance'); return +b.balance; };
async function call(method, path, params = {}, signed = true) {
  const q = new URLSearchParams(signed ? { ...params, recvWindow: 5000, timestamp: Date.now() } : params);
  if (signed) q.append('signature', createHmac('sha256', env(current().mode, 'SECRET')).update(q.toString()).digest('hex'));
  const r = await fetch(`${BASES[current().mode]}${path}?${q}`, { method, headers: signed ? { 'X-MBX-APIKEY': env(current().mode, 'KEY') } : {}, signal: AbortSignal.timeout(8000) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Testnet ${path}: ${body.msg ?? r.status}`), { code: body.code, status: r.status });
  return body;
}
const floor = (x, step) => +(Math.floor(x / +step + 1e-9) * +step).toFixed(String(+step).split('.')[1]?.length ?? (+step < 1 ? -Math.floor(Math.log10(+step)) : 0));
async function rules(symbol) {
  const s = (await call('GET', '/fapi/v1/exchangeInfo', {}, false)).symbols.find(x => x.symbol === symbol);
  if (!s) throw new Error(`${symbol} is not on testnet`);
  const f = t => s.filters.find(x => x.filterType === t);
  return { step: f('MARKET_LOT_SIZE').stepSize, min: +f('MARKET_LOT_SIZE').minQty, tick: f('PRICE_FILTER').tickSize, notional: +(f('MIN_NOTIONAL')?.notional ?? 5) };
}
// Perpetual pairs that can be ordered in the current mode. The testnet lists fewer than the real exchange.
export const tradable = async () => new Set((await call('GET', '/fapi/v1/exchangeInfo', {}, false)).symbols.filter(s => s.status === 'TRADING' && s.contractType === 'PERPETUAL').map(s => s.symbol));
// The testnet has its own prices. Levels worked out from real market data are useless if they differ much.
export function checkPrice(testPrice, price, stop) {
  if (Math.abs(testPrice - price) > 0.25 * Math.abs(price - stop)) throw new Error(`exchange price ${testPrice} is too far from the signal price ${price}`);
}
// Average price of the fills that closed a position, or null if none are found.
export async function exitPrice(p) {
  const fills = (await call('GET', '/fapi/v1/userTrades', { symbol: p.symbol, startTime: Date.parse(p.opened), limit: 100 })).filter(t => t.side === (p.side === 'LONG' ? 'SELL' : 'BUY'));
  const qty = fills.reduce((a, t) => a + +t.qty, 0);
  return qty ? fills.reduce((a, t) => a + t.qty * t.price, 0) / qty : null;
}
const exitSide = side => side === 'LONG' ? 'SELL' : 'BUY';
const market = (symbol, side, quantity, reduceOnly) => call('POST', '/fapi/v1/order', { symbol, side, type: 'MARKET', quantity, newOrderRespType: 'RESULT', ...(reduceOnly && { reduceOnly: true }) });
export const cancelExits = symbol => call('DELETE', '/fapi/v1/algoOpenOrders', { symbol });
export const positions = async () => new Set((await call('GET', '/fapi/v2/positionRisk')).filter(p => +p.positionAmt !== 0).map(p => p.symbol));

// Entry plus exchange-side stop and target. If either exit order fails, the position is closed at once.
export async function open({ symbol, side, qty, price, stop, target, leverage }) {
  if (current().mode === 'live' && !liveEnabled()) throw new Error('live trading is disabled');
  const r = await rules(symbol), quantity = floor(qty, r.step);
  if (quantity < r.min || quantity * price < r.notional) throw new Error('size below exchange minimum');
  if ((await positions()).has(symbol)) throw new Error('testnet already has a position');
  checkPrice(+(await call('GET', '/fapi/v1/premiumIndex', { symbol }, false)).markPrice, price, stop);
  await call('POST', '/fapi/v1/leverage', { symbol, leverage });
  // If the reply is lost the order may still have filled, so close whatever is there.
  const fill = await market(symbol, side === 'LONG' ? 'BUY' : 'SELL', quantity).catch(async e => {
    if ((await positions()).has(symbol)) await market(symbol, exitSide(side), quantity, true);
    throw e;
  });
  try {
    for (const [type, level] of [['STOP_MARKET', stop], ['TAKE_PROFIT_MARKET', target]])
      await call('POST', '/fapi/v1/algoOrder', { algoType: 'CONDITIONAL', symbol, side: exitSide(side), type, triggerPrice: floor(level, r.tick), closePosition: true, workingType: 'MARK_PRICE' });
    placed[symbol] = Date.now();
  } catch (e) {
    await market(symbol, exitSide(side), quantity, true);
    await cancelExits(symbol).catch(() => {});
    throw Object.assign(new Error(`Exit order failed, position closed: ${e.message}`), { code: e.code, status: e.status });
  }
  return { qty: quantity, entry: +fill.avgPrice || price };
}
// Returns the quantity actually reduced. Exit orders stay in place until the position is fully closed.
export async function reduce(p, qty) {
  const quantity = floor(qty, (await rules(p.symbol)).step);
  if (quantity <= 0) return 0;
  await market(p.symbol, exitSide(p.side), quantity, true);
  return quantity;
}
const placed = {};
export async function closePosition(p) {
  await reduce(p, p.qty);
  // Exit orders must rest at least 5 seconds before they are cancelled.
  const wait = (placed[p.symbol] ?? 0) + 5000 - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  await cancelExits(p.symbol);
}
