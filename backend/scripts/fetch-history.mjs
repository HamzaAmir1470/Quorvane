// Downloads public Binance USDT-M futures history for the Quorvane backtest. No API key, no account, read-only.
// Usage (Node 22+):  node fetch-history.mjs            -> ./history/*.csv.gz  (5 pairs, 730 days, 5m candles + funding)
//                    node fetch-history.mjs --days 365 --symbols BTCUSDT,ETHUSDT
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const days = +arg('days', 730), symbols = arg('symbols', 'BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT').split(',');
const to = Date.now(), from = to - days * 864e5, BASE = 'https://fapi.binance.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(path) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(BASE + path);
    if (r.ok) return r.json();
    if (r.status === 429 || r.status === 418) { await sleep(60000); continue; }
    throw new Error(`Binance ${r.status} on ${path}`);
  }
  throw new Error('Rate limited too often');
}
async function pages(path, start, time) {
  const out = [];
  for (let t = start; t < to;) {
    const rows = await get(`${path}&startTime=${t}&endTime=${to}`);
    if (!rows.length) break;
    out.push(...rows); t = time(rows.at(-1)) + 1;
    process.stdout.write(`\r  ${out.length} rows`);
    await sleep(300);
  }
  process.stdout.write('\n');
  return out;
}
await mkdir('history', { recursive: true });
for (const s of symbols) {
  console.log(`${s} 5m candles`);
  const k = await pages(`/fapi/v1/klines?symbol=${s}&interval=5m&limit=1500`, from, x => x[0]);
  const csv = 't,o,h,l,c,v\n' + k.filter(x => x[6] < to).map(x => [x[0], x[1], x[2], x[3], x[4], x[5]].join(',')).join('\n');
  await writeFile(`history/${s}-5m.csv.gz`, gzipSync(csv, { level: 9 }));
  console.log(`${s} funding`);
  const f = await pages(`/fapi/v1/fundingRate?symbol=${s}&limit=1000`, from, x => x.fundingTime);
  await writeFile(`history/${s}-funding.csv.gz`, gzipSync('t,rate\n' + f.map(x => `${x.fundingTime},${x.fundingRate}`).join('\n')));
}
console.log('Done. Zip the "history" folder and attach it in the chat.');
