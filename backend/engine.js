import { readFile } from 'node:fs/promises';
import { gate, trail } from './algos.js';
import { prune, traded, dayOf } from './retention.js';
import * as ex from './exchange.js';
import { scan, universe, btcBias, path } from './market.js';
import { fundamentals, fuse } from './fundamental.js';
import { checkEntry, handleError, record } from './compliance.js';
import { updateRisk, positionSize, rejection } from './risk.js';
import { TIMEFRAMES } from './signal.js';
import { defaults } from './settings.js';
import { queue, fmt, alertsConfigured } from './alerts.js';
import { audit } from './ops/audit.js';
const FEE = 0.0005, now = () => new Date().toISOString();
export const fresh = () => ({ _id: 'main', settings: defaults(), analysis: false, auto: false, wallet: 10000, peak: 10000, day: '', dayStart: 10000, mode: 'paper', halted: '', halts: {}, kill: '', scope: '', nextId: 1, positions: [], signals: [], history: [], watch: [], events: [], scan: { pairs: 0, evaluated: 0, seconds: null, fetched: 0, errors: 0 }, last: { at: null, seconds: null, ok: null, message: '' } });
const log = (s, msg, level = 'info') => s.events = [{ ts: now(), level, msg }, ...s.events].slice(0, 50);
const pnl = p => (p.mark - p.entry) * p.qty * (p.side === 'LONG' ? 1 : -1);
const equity = s => s.wallet + s.positions.reduce((a, p) => a + pnl(p), 0);

export function close(s, p, price, reason) {
  p.mark = price;
  const lastFees = (p.entry + price) * p.qty * FEE, last = pnl(p) - lastFees;
  s.wallet += last;
  const fees = lastFees + (p.fees ?? 0), net = last + (p.banked ?? 0), r = net / p.risk;
  s.positions = s.positions.filter(x => x !== p);
  s.history = [{ id: p.id, symbol: p.symbol, side: p.side, qty: p.qty0 ?? p.qty, entry: p.entry, exit: price, pnl: net, fees, r, reason, setup: p.setup, opened: p.opened, closed: now() }, ...s.history].slice(0, 200);
  const sig = s.signals.find(x => x.id === p.id) ?? s.archive?.find(x => x.id === p.id);
  if (sig) Object.assign(sig, { outcome: net > 0 ? 'win' : 'loss', r });
  updateRisk(s, equity(s));
  log(s, `Closed ${p.symbol} (${reason}) ${net.toFixed(2)} USDT`);
  audit(s, 'trade', `Closed ${p.side.toLowerCase()} ${p.symbol} (${reason})`, { symbol: p.symbol, side: p.side, qty: p.qty0 ?? p.qty, entry: p.entry, exit: price, pnl: +net.toFixed(4), r: +r.toFixed(3), reason });
  queue(s, 'exit', `${fmt.side(p.side)} ${p.symbol} closed by ${reason} at ${fmt.num(price)}: ${net >= 0 ? '+' : ''}${net.toFixed(2)} USDT (${r >= 0 ? '+' : ''}${r.toFixed(2)}R)`);
}

// Demo positions are closed on the testnet first. On failure the position and its exit orders are kept.
export async function exit(s, p, price, reason) {
  try { if (p.demo) await ex.closePosition(p); close(s, p, price, reason); }
  catch (e) { log(s, `Could not close ${p.symbol}: ${e.message}`, 'error'); }
}

async function takeHalf(s, p, price) {
  let half = p.qty / 2;
  if (p.demo) half = await ex.reduce(p, half).catch(e => { log(s, `Half exit failed on ${p.symbol}: ${e.message}`, 'error'); return 0; });
  if (!half) return;
  const fees = (p.entry + price) * half * FEE, net = pnl({ ...p, qty: half, mark: price }) - fees;
  Object.assign(p, { qty0: p.qty, qty: p.qty - half, fees, banked: net });
  s.wallet += net;
  log(s, `Took half profit on ${p.symbol}: ${net.toFixed(2)} USDT`);
  audit(s, 'trade', `Took half profit on ${p.symbol}`, { symbol: p.symbol, side: p.side, exit: price, pnl: +net.toFixed(4) });
  queue(s, 'exit', `${fmt.side(p.side)} ${p.symbol}: half closed at ${fmt.num(price)} for ${net >= 0 ? '+' : ''}${net.toFixed(2)} USDT, the rest stays open`);
}

// Trend Pro and Trend Swing exits. Pro: after the half exit the stop moves to break-even (plus fees), then trails `exits.trail` ATR
// behind the best price. Swing (trailFromStart): no half exit, the trail runs from the first candle.
// key 'stop' moves the engine's own stop (paper); 'soft' keeps a separate level for exchange positions.
function protect(p, key) {
  if (!p.exits?.breakeven) return;
  const be = p.entry * (1 + (p.side === 'LONG' ? 2 : -2) * FEE), cur = p[key] ?? p.stop;
  p[key] = p.side === 'LONG' ? Math.max(cur, be) : Math.min(cur, be);
  p.moved = true;
}
function follow(p, price, key) {
  const long = p.side === 'LONG';
  p.best = long ? Math.max(p.best ?? p.entry, price) : Math.min(p.best ?? p.entry, price);
  if (!(p.banked || p.exits?.trailFromStart) || !p.exits?.trail || !p.atr) return;
  const level = p.best - (long ? 1 : -1) * p.exits.trail * p.atr, cur = p[key] ?? p.stop;
  p[key] = long ? Math.max(cur, level) : Math.min(cur, level);
  p.moved = true;
}
// Checks a signal's levels before it is shown or traded: the stop must sit on the losing side, both targets on the
// winning side in order, and a short's target can never reach zero (it is pulled in to a 60% fall at most).
// A missing first target is set at 1.5R. Returns null when the levels make no sense, and the signal is dropped.
export const MAX_FALL = 0.6;
export function saneLevels(direction, entry, stop, tp1, tp2) {
  const dir = direction === 'LONG' ? 1 : -1, dist = Math.abs(entry - stop), floor = entry * (1 - MAX_FALL);
  if (!(entry > 0) || !(dist > 0) || (stop - entry) * dir >= 0) return null;
  const fix = t => (t == null || !Number.isFinite(t) || (t - entry) * dir <= 0 ? null : dir < 0 ? Math.max(floor, t) : t);
  const a = fix(tp1) ?? fix(entry + dir * 1.5 * dist) ?? floor;
  let b = fix(tp2);
  if (b == null || (b - a) * dir <= 0) b = dir > 0 ? a + dist : Math.max(floor, a - dist);
  if (dir < 0 && b >= a) return { stop, tp1: Math.max(floor, Math.min(a, entry - 0.5 * dist)), tp2: floor };
  return { stop, tp1: a, tp2: b };
}
// Counts one signal against the plan's daily allowance. Returns false, and logs once a day, when the allowance is used up.
export function takeQuota(s, limit, now = Date.now()) {
  const today = dayOf(now);
  if (s.quota?.day !== today) s.quota = { day: today, used: 0, full: false };
  if (limit != null && s.quota.used >= limit) {
    if (!s.quota.full) { s.quota.full = true; log(s, limit ? `Daily signal limit reached (${limit}). New signals resume tomorrow, and open trades are still managed.` : 'No active plan, so no new signals. Open trades are still managed.'); }
    return false;
  }
  s.quota.used++;
  return true;
}
// A trade that has not reached its first target within the strategy's holding limit is closed.
const expired = p => p.exits?.maxHoldMs && !p.banked && Date.now() - Date.parse(p.opened) >= p.exits.maxHoldMs;

// The slow part (downloading and analysing candles). It changes nothing, so it runs without the account lock.
export async function fetchMarket(s) {
  const cfg = s.settings;
  let pairs = cfg.symbols.split(',');
  let listed;
  if (s.analysis && s.mode !== 'paper') {
    try { listed = await ex.tradable(); pairs = pairs.filter(x => listed.has(x)); }
    catch (e) { log(s, `Could not load exchange pairs: ${e.message}`, 'error'); pairs = []; }
  }
  if (s.analysis && cfg.scan_top_n && (s.mode === 'paper' || listed)) pairs = await universe(cfg.scan_top_n, listed).catch(e => { log(s, `Universe failed: ${e.message}`, 'error'); return pairs; });
  const names = [...new Set([...(s.analysis ? pairs : []), ...s.positions.map(p => p.symbol)])];
  const { data, errors: failed } = await scan(names, ['5m', '15m', '30m', '1h', '4h'].filter(t => cfg[`tf_${t}`]), cfg.strategy);
  return { pairs, names, data, failed };
}

// limits.signalsPerDay: the plan's daily signal allowance (null or missing means no limit). Open positions are always managed.
export async function cycle(s, market, limits = {}) {
  const start = Date.now(), cfg = s.settings;
  const { pairs, names, data, failed } = market ?? await fetchMarket(s);
  for (const [x, why] of Object.entries(failed).slice(0, 5)) log(s, `No data for ${x}: ${why}`, 'error');
  if (s.mode !== 'paper') {
    try {
      s.wallet = await ex.balance();
      const live = await ex.positions();
      const unknown = [...live].filter(x => !s.positions.some(p => p.symbol === x));
      if (unknown.length) s.halted = `Unmanaged position on the exchange (${unknown.join(', ')}). Check it has a stop, close it on Binance, then press Resume.`;
      for (const p of s.positions.filter(p => p.demo && !live.has(p.symbol))) {
        await ex.cancelExits(p.symbol);
        const fill = await ex.exitPrice(p).catch(() => null);
        close(s, p, fill ?? data[p.symbol]?.price ?? p.mark, fill ? 'closed on exchange' : 'closed on exchange (estimated price)');
      }
    } catch (e) { log(s, `Exchange sync failed: ${e.message}`, 'error'); }
  }
  for (const p of [...s.positions]) {
    const d = data[p.symbol]; if (!d) continue;
    p.mark = d.price;
    if (p.demo) {
      // The exchange holds the original stop and the final target. The half exit, break-even, trailing and time exits are
      // the engine's: it closes at market when the mark crosses them. The exchange stop stays as the backstop.
      const long = p.side === 'LONG';
      if (p.tp1 && !p.banked && (long ? p.mark >= p.tp1 : p.mark <= p.tp1)) { await takeHalf(s, p, p.mark); if (p.banked) protect(p, 'soft'); }
      if (p.exits) follow(p, p.mark, 'soft');
      if (p.soft && (long ? p.mark <= p.soft : p.mark >= p.soft)) await exit(s, p, p.mark, 'trailing stop');
      else if (expired(p)) await exit(s, p, p.mark, 'time');
      continue;
    }
    const bars = await path(p.symbol, p.checked ?? Date.parse(p.opened)).catch(() => []);
    const long = p.side === 'LONG';
    let done = false;
    for (const b of [...bars, { o: p.mark, h: p.mark, l: p.mark }]) {
      // If one minute touches both, the stop is assumed to come first. A gap fills at the open.
      if (long ? b.l <= p.stop : b.h >= p.stop) { close(s, p, long ? Math.min(p.stop, b.o) : Math.max(p.stop, b.o), p.moved ? 'trailing stop' : 'stop'); done = true; break; }
      if (long ? b.h >= p.tp : b.l <= p.tp) { close(s, p, p.tp, 'target'); done = true; break; }
      if (p.tp1 && !p.banked && (long ? b.h >= p.tp1 : b.l <= p.tp1)) { await takeHalf(s, p, p.tp1); if (p.banked) protect(p, 'stop'); }
      if (b.t) { p.checked = b.t; if (cfg.use_trail) trail(p, long ? b.h : b.l); if (p.exits) follow(p, long ? b.h : b.l, 'stop'); }
    }
    if (!done && expired(p)) close(s, p, p.mark, 'time');
  }
  updateRisk(s, equity(s));
  if (s.analysis) {
    s.btcBias = await btcBias().catch(() => 0);
    const views = await fundamentals(pairs, m => log(s, m, 'error'));
    const fused = Object.fromEntries(pairs.filter(x => data[x]).map(x => [x, fuse(data[x], views[x], 0.55, x === 'BTCUSDT' ? 0 : s.btcBias)]));
    s.watch = Object.entries(fused).map(([symbol, f]) => ({ symbol, price: data[symbol].price, regime: data[symbol].regime, direction: f.direction, setup: data[symbol].setup?.label ?? '', confidence: f.confidence, note: f.why }))
      .sort((a, b) => b.confidence - a.confidence).map((w, i) => ({ ...w, rank: i + 1 }));
    const model = await readFile(new URL('./data/meta.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => null);
    for (const w of s.watch) {
      const d = data[w.symbol];
      if (w.direction === 'FLAT' || s.signals.some(x => x.symbol === w.symbol && (x.strategy ?? cfg.strategy) === cfg.strategy && (x.evidence_time === d.time || Date.now() - Date.parse(x.ts) < cfg.cooldown * 1000))) continue;
      const lv = saneLevels(w.direction, d.price, d.stop, d.tp1, d.tp2);
      if (!lv) { log(s, `Skipped ${w.symbol}: the stop or targets did not make sense`); continue; }
      // The watch list is sorted by confidence, so a daily limit keeps the strongest setups of the day.
      if (!takeQuota(s, limits.signalsPerDay)) continue;
      const entry = d.price, dist = Math.abs(d.price - d.stop);
      const sig = { id: s.nextId++, ts: now(), strategy: cfg.strategy, symbol: w.symbol, direction: w.direction, setup: w.setup, timeframe: d.timeframe, evidence: d.setup.text, evidence_time: d.time, confidence: w.confidence, entry, stop: lv.stop, tp1: lv.tp1, tp2: lv.tp2, reason: d.note, action: 'signal only', mode: s.mode, outcome: 'pending', r: null, candles: d.candles, lines: d.lines };
      // Every signal that is not traded says why.
      const skip = why => sig.reason = `${d.note} · Not traded: ${why}`;
      if (!s.auto) skip('auto trade is off');
      else if (w.confidence < cfg.min_confidence) skip(`confidence ${Math.round(w.confidence * 100)}% is below ${Math.round(cfg.min_confidence * 100)}%`);
      else {
        const extra = gate(cfg, { ...d, direction: w.direction, confidence: w.confidence }, s.positions, model);
        const eq = equity(s), available = eq - s.positions.reduce((t, p) => t + p.entry * p.qty / p.leverage, 0);
        const qty = positionSize({ equity: eq, riskPct: cfg.risk_pct * fused[w.symbol].size * extra.mult, entry, stop: sig.stop, leverage: cfg.leverage, available });
        const size = s.mode === 'live' ? Math.min(qty, (+process.env.LIVE_MAX_NOTIONAL || 100) / entry) : qty;
        const why = extra.why || rejection(s, { symbol: w.symbol, equity: eq, available, newRisk: size * dist, entry, stop: sig.stop }) || (size ? '' : 'size below minimum notional') || checkEntry(s, w.symbol, size * entry);
        if (why) { skip(why); log(s, `Skipped ${w.symbol}: ${why}`); }
        else try {
          const fill = s.mode !== 'paper' ? await ex.open({ symbol: w.symbol, side: w.direction, qty: size, price: entry, stop: sig.stop, target: sig.tp2, leverage: cfg.leverage }) : { qty: size, entry };
          s.positions.push({ id: sig.id, symbol: w.symbol, side: w.direction, qty: fill.qty, entry: fill.entry, mark: entry, stop: sig.stop, tp: sig.tp2, tp1: sig.tp1, risk: fill.qty * Math.abs(fill.entry - sig.stop), leverage: cfg.leverage, setup: w.setup, opened: now(), demo: s.mode !== 'paper', atr: d.atr ?? d.features?.atr, ...(d.exits && { exits: d.exits, best: fill.entry }), strategy: cfg.strategy });
          record(size * entry, fill.qty * fill.entry, Date.now(), s._id);
          sig.action = `${s.mode === 'demo' ? 'testnet' : s.mode} trade`; log(s, `Opened ${w.direction} ${w.symbol}`);
          audit(s, 'trade', `Opened ${w.direction.toLowerCase()} ${w.symbol}`, { symbol: w.symbol, side: w.direction, qty: fill.qty, entry: fill.entry, stop: sig.stop, target: sig.tp2, leverage: cfg.leverage, setup: w.setup });
          queue(s, 'open', `${fmt.side(w.direction)} ${w.symbol}: ${fmt.num(fill.qty)} at ${fmt.num(fill.entry)}, stop ${fmt.num(sig.stop)}, target ${fmt.num(sig.tp2)}`);
        } catch (e) { skip(e.message); handleError(s, w.symbol, e); log(s, `Order failed for ${w.symbol}: ${e.message}`, 'error'); }
      }
      s.signals = [sig, ...s.signals];
      queue(s, 'signal', `${fmt.side(sig.direction)} ${sig.symbol}, ${sig.setup || 'signal'}: entry ${fmt.num(sig.entry)}, stop ${fmt.num(sig.stop)}, target ${fmt.num(sig.tp2)} (${sig.action === 'signal only' ? 'not traded' : sig.action})`);
    }
  }
  riskAlerts(s);
  prune(s);
  const seconds = (Date.now() - start) / 1000, ok = Object.keys(data).length, errors = names.length - ok;
  s.scan = { pairs: names.length, evaluated: s.watch.length, seconds, fetched: ok, errors };
  s.last = { at: now(), seconds, ok: !errors, message: errors ? `${errors} pairs failed` : 'ok' };
}

// One email when a safety limit trips or trading halts, not one per cycle while it stays tripped.
export function riskAlerts(s) {
  for (const [key, text] of [['kill', s.kill && `Safety limit reached: ${s.kill}. Auto trading is off and new trades are blocked until you reset the limits.`], ['halted', s.halted && `Trading halted: ${s.halted}`]]) {
    const seen = `alerted_${key}`;
    if (text && s[seen] !== s[key]) { queue(s, 'risk', text); audit(s, 'risk', text); s[seen] = s[key]; }
    else if (!text) s[seen] = '';
  }
}
export function snapshot(s) {
  const c = s.settings, eq = equity(s), done = s.history, wins = done.filter(h => h.pnl > 0).length, total = done.reduce((a, h) => a + h.r, 0);
  const rate = done.length ? wins / done.length : null, round = x => +x.toFixed(3);
  return { now: now(), mode: s.mode, analysis_enabled: s.analysis, manage_only: !!c.manage_only, auto_trade_enabled: s.auto, risk_pct: c.risk_pct, leverage: c.leverage, pairs: s.scan.pairs || c.scan_top_n || c.symbols.split(',').length, timeframes: c.strategy === 'trend_swing' ? ['4h'] : c.strategy === 'trend_pro' ? ['1h', '4h'] : ['5m', '15m', '30m', '1h', '4h'].filter(t => c[`tf_${t}`]), strategy: c.strategy, max_positions: c.max_positions, max_total_risk_pct: c.max_total_risk, halted: s.halted, kill_switch: !!s.kill, kill_reason: s.kill, keys: { demo: ex.hasKeys(), live: ex.hasKeys('live') }, live_enabled_on_server: ex.liveEnabled(), venue_ready: true, venue_error: '', live_phrase: 'LIVE', alerts_configured: alertsConfigured(), signals_used_today: s.quota?.day === dayOf(Date.now()) ? s.quota.used : 0, cycle_seconds: Math.max(15, +(process.env.CYCLE_SECONDS || 60)), paper_equity: eq, min_notional: 5, auto_min_confidence: c.min_confidence, entry_mode: 'market', btc_bias: s.btcBias ?? 0, paused: s.halts, next_cycle_in: null, last_cycle: s.last, scan: s.scan, watch: s.watch, events: s.events,
    account: { mode: s.mode, source: s.mode === 'paper' ? 'local ledger' : 'exchange balance', as_of: now(), wallet: s.wallet, equity: eq, available: eq - s.positions.reduce((a, p) => a + p.entry * p.qty / p.leverage, 0), unrealized: eq - s.wallet, margin_ratio: 0, daily_pnl_pct: (eq - s.dayStart) / s.dayStart * 100, drawdown_pct: Math.max(0, (s.peak - eq) / s.peak * 100), kill_switch: !!s.kill, kill_reason: s.kill, open_risk_pct: s.positions.reduce((a, p) => a + p.risk, 0) / eq * 100, max_positions: c.max_positions },
    positions: s.positions.map(p => ({ symbol: p.symbol, side: p.side, qty: p.qty, entry: p.entry, mark: p.mark, pnl: pnl(p), liq: 0, stop: p.soft ?? p.stop, hard_stop: p.stop, trailing: !!p.moved, tp1: p.tp1 ?? null, tp: p.tp, leverage: p.leverage, protected: true, opened: p.opened, setup: p.setup })),
    // Only the active strategy's signals are shown, plus any signal whose trade is still open.
    signals: s.signals.filter(x => dayOf(x.ts) === dayOf(Date.now()) && (x.strategy === c.strategy || s.positions.some(p => p.id === x.id))).sort((a, b) => traded(b) - traded(a) || b.id - a.id).slice(0, 120).map(({ candles, lines, ...x }) => x),
    past_signals: [...s.signals.filter(x => traded(x) && dayOf(x.ts) !== dayOf(Date.now())), ...(s.archive ?? [])].slice(0, 100).map(({ candles, lines, ...x }) => x),
    scorecard: { resolved: done.length, wins, losses: done.length - wins, win_rate: rate, avg_r: done.length ? round(total / done.length) : null, total_r: round(total), pending: s.signals.filter(x => x.outcome === 'pending').length, by_setup: [...new Set(done.map(h => h.setup))].map(setup => { const g = done.filter(h => h.setup === setup); return { setup, n: g.length, win_rate: g.filter(h => h.pnl > 0).length / g.length, avg_r: round(g.reduce((a, h) => a + h.r, 0) / g.length) }; }), enough_data: done.length >= 20 },
    history: { rows: done, count: done.length, net_pnl: done.reduce((a, h) => a + h.pnl, 0), win_rate: rate, fees: done.reduce((a, h) => a + h.fees, 0) } };
}
