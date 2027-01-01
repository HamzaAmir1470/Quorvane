// Demo engine: lets you click through the web app with a sample Paper account, without MongoDB, Binance or keys.
//   cd backend && npm run demo        (listens on 127.0.0.1:8000)
//   web/.env.local: ENGINE_URL=http://127.0.0.1:8000, ENGINE_TOKEN=any 16+ characters, SESSION_SECRET=any 32+ characters
//   cd web && npm run dev, then sign in with any email and password. Nothing you click is saved or sent anywhere.
// History rows are Trend Swing trades from data/backtest-report.json (simulated, not real trades). Run npm run research first.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fresh, snapshot } from '../engine.js';
import { schema } from '../settings.js';
import { publicPlans, publicPlan, topPlan } from '../billing.js';
const report = JSON.parse(readFileSync(new URL('../data/backtest-report.json', import.meta.url), 'utf8'));
const s = fresh(), now = Date.now(), iso = t => new Date(t).toISOString();
Object.assign(s, { analysis: true, auto: false, mode: 'paper' });
s.settings.strategy = 'trend_swing';
const trades = report.strategies.trend_swing.recentTrades.slice(-25), shift = now - 2 * 864e5 - trades.at(-1).closed;
s.history = trades.map((t, i) => ({ id: 100 + i, symbol: t.symbol, side: t.side, qty: +(t.qty ?? 1).toFixed?.(4) || 1, entry: t.entry, exit: t.exit, pnl: t.pnl, fees: t.fees, r: t.r, reason: t.reason, setup: t.setup, opened: iso(t.opened + shift), closed: iso(t.closed + shift) })).reverse();
const net = s.history.reduce((a, h) => a + h.pnl, 0);
s.wallet = 10000 + net; s.peak = Math.max(s.wallet, 10450); s.dayStart = s.wallet - 38; s.day = iso(now).slice(0, 10);
s.positions = [
  { id: 201, symbol: 'ETHUSDT', side: 'LONG', qty: 1.85, entry: 1548.2, mark: 1595.1, stop: 1561.4, tp1: null, tp: 1891.0, risk: 72, leverage: 3, setup: 'SWING_BREAKOUT', opened: iso(now - 30 * 36e5), atr: 18.4, exits: { trail: 3, trailFromStart: true }, best: 1616.6, moved: true },
  { id: 202, symbol: 'SOLUSDT', side: 'SHORT', qty: 24, entry: 61.9, mark: 60.58, stop: 64.95, tp1: null, tp: 37.5, risk: 73, leverage: 3, setup: 'SWING_BREAKOUT', opened: iso(now - 9 * 36e5), atr: 1.22, exits: { trail: 3, trailFromStart: true }, best: 60.3 },
];
const sig = (id, symbol, direction, entry, stop, tp2, mins, action, setup) => ({ id, ts: iso(now - mins * 6e4), symbol, direction, setup, timeframe: '4h', evidence: `${setup} on the 4h chart, with the 4h trend`, evidence_time: iso(now - mins * 6e4), confidence: 0.86, entry, stop, tp1: null, tp2, reason: action === 'signal only' ? '4h ADX 27, stop 2.5 ATR(4h) · Not traded: auto trade is off' : '4h ADX 31, stop 2.5 ATR(4h)', action, mode: 'paper', outcome: 'pending', r: null, candles: [], lines: [] });
s.signals = [sig(203, 'XRPUSDT', 'SHORT', 0.8024, 0.8411, 0.6475, 25, 'signal only', '5-day breakdown'), sig(202, 'SOLUSDT', 'SHORT', 61.9, 64.95, 37.5, 540, 'paper trade', '5-day breakdown'), sig(201, 'ETHUSDT', 'LONG', 1548.2, 1502.1, 1891.0, 1800, 'paper trade', '5-day breakout')];
s.watch = [['ETHUSDT', 1595.1, 'TRENDING_UP', 'LONG', 0.86], ['SOLUSDT', 60.58, 'TRENDING_DOWN', 'SHORT', 0.84], ['XRPUSDT', 0.8024, 'TRENDING_DOWN', 'SHORT', 0.86], ['BTCUSDT', 49882, 'RANGING', 'FLAT', 0], ['BNBUSDT', 470.7, 'RANGING', 'FLAT', 0]]
  .map(([symbol, price, regime, direction, confidence], i) => ({ symbol, price, regime, direction, setup: direction === 'FLAT' ? '' : '5-day breakout', confidence, note: direction === 'FLAT' ? 'No 4h trend (ADX below 20 or EMAs mixed)' : '4h ADX 28', rank: i + 1 }));
s.scan = { pairs: 20, evaluated: 20, seconds: 3.4, fetched: 20, errors: 0 }; s.last = { at: iso(now - 20e3), seconds: 3.4, ok: true, message: 'ok' };
s.events = [{ ts: iso(now - 25 * 6e4), level: 'info', msg: 'Skipped XRPUSDT: auto trade is off' }];
const day = h => new Date(now - h * 36e5);
const audit = [
  { kind: 'trade', action: 'Opened short SOLUSDT', detail: { symbol: 'SOLUSDT', side: 'SHORT', qty: 24, entry: 61.9, stop: 64.95, target: 37.5, leverage: 3 }, at: day(9), mode: 'paper' },
  { kind: 'trade', action: 'Opened long ETHUSDT', detail: { symbol: 'ETHUSDT', side: 'LONG', qty: 1.85, entry: 1548.2, stop: 1502.1, target: 1891, leverage: 3 }, at: day(30), mode: 'paper' },
  { kind: 'settings', action: 'Changed 2 settings', detail: { changes: [{ field: 'risk_pct', from: 1, to: 0.75 }, { field: 'max_positions', from: 5, to: 4 }] }, at: day(31), mode: 'paper' },
  { kind: 'trading', action: 'Turned the market scanner on', detail: {}, at: day(32), mode: 'paper' },
  { kind: 'account', action: 'Signed in', detail: {}, at: day(32.1), mode: 'paper' },
];
const ok = () => ({ ...snapshot(s), plan: publicPlan(topPlan()), billing_enabled: false }), routes = { 'POST auth/login': b => ({ email: String(b.email || 'demo@example.com').toLowerCase() }), 'POST auth/signup': () => ({ ok: true }), 'POST auth/verify': b => ({ email: String(b.email || 'demo@example.com').toLowerCase() }),
  'POST analysis': ok, 'POST autotrade': ok, 'POST mode': ok, 'POST close': ok, 'POST flatten': ok, 'POST resume': ok, 'POST risk/reset': ok, 'POST paper-balance': ok, 'PUT settings': () => schema(s.settings), 'POST settings/reset': () => schema(s.settings), 'POST history/clear': ok,
  'GET state': ok, 'GET plans': () => publicPlans(), 'GET audit': () => ({ entries: audit, kinds: [] }), 'POST alerts/test': () => ({ sent: false, to: 'demo' }), 'GET settings': () => schema(s.settings), 'GET backtest': () => report, 'GET keys': () => ({}), 'GET billing': () => ({ enabled: false, plan: publicPlan(topPlan()), source: 'billing off', status: null, renews: null, trialEnds: null, renewal: null, renewProvider: null, autoRenew: true, graceDays: 7, trialDays: 7, pkrPerUsd: null, mode: 'sandbox', plans: publicPlans().plans, providers: [], charges: {} }), 'GET payments': () => ({ payments: [] }) };
createServer((req, res) => {
  const path = req.url.replace(/^\/api\//, '').split('?')[0], fn = routes[`${req.method} ${path}`];
  let body = '';
  req.on('data', c => { body += c; }).on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (!fn) { res.statusCode = 404; return res.end(JSON.stringify({ detail: 'The demo engine does not support this.' })); }
    let b = {}; try { b = JSON.parse(body || '{}'); } catch {}
    res.end(JSON.stringify(fn(b)));
  });
}).listen(+(process.env.PORT || 8000), '127.0.0.1', () => console.log(`Demo engine on http://127.0.0.1:${process.env.PORT || 8000} (sample data, nothing is saved)`));
