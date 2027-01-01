// Market-wide scanner: universe by 24h volume, klines cached until the candle closes.
import { features } from './algos.js';
import { evaluate, trendScore, TIMEFRAMES } from './signal.js';
import { evaluateTrendPro, evaluateSwing } from './quant/trendpro.js';
const get = async path => {
  const r = await fetch(`https://fapi.binance.com${path}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`Binance ${r.status}`), { status: r.status });
  return r.json();
};
const optional = path => get(path).catch(() => null);
export async function universe(top, tradable, minVolume = 0) {
  const [info, tickers] = await Promise.all([get('/fapi/v1/exchangeInfo'), get('/fapi/v1/ticker/24hr')]);
  const ok = new Set(info.symbols.filter(s => s.status === 'TRADING' && s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT').map(s => s.symbol));
  return tickers.filter(t => ok.has(t.symbol) && (!tradable || tradable.has(t.symbol)) && +t.quoteVolume >= minVolume).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, top).map(t => t.symbol);
}
const cache = new Map();
async function klines(symbol, tf, fresh, limit = 300) {
  const key = `${symbol}${tf}:${limit}`, hit = cache.get(key);
  if (!fresh && hit && Date.now() < hit.at(-1).end + 2500) return hit;
  // 499 candles still cost request weight 2, like 300.
  const rows = (await get(`/fapi/v1/klines?symbol=${symbol}&interval=${tf}&limit=${limit}`)).map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], end: k[6] }));
  cache.set(key, rows);
  return rows;
}
async function analyse(symbol, mark, allowed, strategyOnly) {
  const all = await Promise.all(TIMEFRAMES.map(tf => klines(symbol, tf, !mark)));
  const m30 = allowed?.includes('30m') ? (await klines(symbol, '30m', !mark)).filter(x => x.end < Date.now()) : undefined;
  const price = mark?.price ?? all[0].at(-1).c, frames = all.map(k => k.filter(x => x.end < Date.now())), fundingRate = mark?.funding ?? 0;
  let res = evaluate(frames, price, 0.55, { strategyOnly, fundingRate, allowed, m30 });
  if (res.direction !== 'FLAT') {
    const [f, oi] = await Promise.all([optional(`/fapi/v1/fundingRate?symbol=${symbol}&limit=48`), optional(`/futures/data/openInterestHist?symbol=${symbol}&period=1h&limit=48`)]);
    res = evaluate(frames, price, 0.55, { strategyOnly, fundingRate, allowed, m30, funding: Array.isArray(f) ? f.map(x => +x.fundingRate) : [], openInterest: Array.isArray(oi) ? oi.map(x => +x.sumOpenInterest) : [] });
  }
  const tf = res.tf ?? '5m', k = tf === '30m' ? m30 : frames[TIMEFRAMES.indexOf(tf)], keep = res.lines ? 200 : 80, off = Math.max(0, k.length - keep);
  return { ...res, ...(frames[2].length >= 210 && { features: features(frames[2]) }), pattern: res.lines ? 1 : 0, price, timeframe: tf, candles: res.direction === 'FLAT' ? [] : k.slice(-keep), lines: (res.lines ?? []).map(l => ({ ...l, x1: l.x1 - off, x2: l.x2 - off })), time: new Date(k.at(-1).end).toISOString() };
}
// Trend Pro reads closed 1h and 4h candles (and Bitcoin's 4h trend for altcoins). Same code as research/run.js.
async function analyseTrend(symbol, mark) {
  const closed = k => k.filter(x => x.end < Date.now());
  const [h1, h4, btc] = await Promise.all([klines(symbol, '1h', !mark, 499), klines(symbol, '4h', !mark, 499), symbol === 'BTCUSDT' ? null : klines('BTCUSDT', '4h', false, 499)]);
  const c1 = closed(h1), c4 = closed(h4), price = mark?.price ?? h1.at(-1).c;
  const res = evaluateTrendPro(c1, c4, { funding: mark?.funding ?? 0, btcH4: btc ? closed(btc) : undefined });
  const k = c1.slice(-80), base = {
    ...res, ...(c1.length >= 210 && { features: features(c1) }), pattern: 0, price, timeframe: '1h', lines: [],
    candles: res.direction === 'FLAT' ? [] : k, time: new Date(c1.at(-1).end).toISOString(), regime: res.regime ?? 'RANGING',
  };
  if (res.direction === 'FLAT') return base;
  // Levels were set on the 1h close. Keep the same distances from the current mark price.
  const shift = x => x == null ? null : price * x / res.entry;
  return { ...base, stop: shift(res.stop), tp1: shift(res.tp1), tp2: shift(res.tp2) };
}
// Trend Swing reads closed 4h candles only (plus Bitcoin's 4h trend for altcoins). Same code as research/run.js.
async function analyseSwing(symbol, mark) {
  const closed = k => k.filter(x => x.end < Date.now());
  const [h4, btc] = await Promise.all([klines(symbol, '4h', !mark, 499), symbol === 'BTCUSDT' ? null : klines('BTCUSDT', '4h', false, 499)]);
  const c4 = closed(h4), price = mark?.price ?? h4.at(-1).c;
  const res = evaluateSwing(c4, { funding: mark?.funding ?? 0, btcH4: btc ? closed(btc) : undefined });
  const base = { ...res, ...(c4.length >= 210 && { features: features(c4) }), pattern: 0, price, timeframe: '4h', lines: [], candles: res.direction === 'FLAT' ? [] : c4.slice(-80), time: new Date(c4.at(-1).end).toISOString(), regime: res.regime ?? 'RANGING' };
  if (res.direction === 'FLAT') return base;
  const shift = x => x == null ? null : price * x / res.entry;
  return { ...base, stop: shift(res.stop), tp1: null, tp2: shift(res.tp2) };
}
export async function scan(symbols, allowed, strategy) {
  const strategyOnly = strategy === 'pattern' || strategy === true;
  const all = await optional('/fapi/v1/premiumIndex');
  const marks = new Map((Array.isArray(all) ? all : []).map(x => [x.symbol, { price: +x.markPrice, funding: +x.lastFundingRate }]));
  const data = {}, errors = {}, queue = [...symbols];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let s; (s = queue.shift());) {
      try { data[s] = strategy === 'trend_swing' ? await analyseSwing(s, marks.get(s)) : strategy === 'trend_pro' ? await analyseTrend(s, marks.get(s)) : await analyse(s, marks.get(s), allowed, strategyOnly); }
      catch (e) { errors[s] = e.message; if (e.status === 429 || e.status === 418) queue.length = 0; }
    }
  }));
  return { data, errors };
}
// Bitcoin trend from closed 1h and 4h candles, about -1 to 1.
export async function btcBias() {
  const [h1, h4] = await Promise.all(['1h', '4h'].map(async tf => (await klines('BTCUSDT', tf)).filter(x => x.end < Date.now())));
  return h1.length < 210 || h4.length < 210 ? 0 : 0.4 * trendScore(h1) + 0.6 * trendScore(h4);
}
// One-minute candles since a time, so a stop or target touched between two scans is not missed.
export async function path(symbol, since) {
  return (await get(`/fapi/v1/klines?symbol=${symbol}&interval=1m&startTime=${since}&limit=1500`)).map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3] }));
}
