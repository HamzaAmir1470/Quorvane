// Portfolio simulator on 5-minute candles. It applies the same limits as the live engine:
// fixed-fraction risk, leverage cap, liquidation buffer, max positions, total open risk, daily loss limit,
// one position per pair, taker fees, slippage, and real funding payments every 8 hours.
// If one candle touches both the stop and a target, the stop is assumed to fill first.
import { positionSize, liquidationSafe } from '../risk.js';

export const COSTS = Object.freeze({ fee: 0.0005, slip: 0.0002, stopSlip: 0.0005 });
export const LIMITS = Object.freeze({ equity: 10000, riskPct: 1, leverage: 3, maxPositions: 5, maxTotalRisk: 6, dailyLoss: 3, maxDrawdown: null, minNotional: 50 });
const DAY = 864e5, M5 = 3e5;

// market: { SYMBOL: { b5: {t,o,h,l,c}, funding: [{t, rate}] } }
// signals: { SYMBOL: [{ t: entry time (a 5m open), direction, stop, tp1, tp2, atr, exits?, size?, setup, confidence }] } sorted by t.
export function simulate(market, signals, limits = {}, costs = {}) {
  const L = { ...LIMITS, ...limits }, K = { ...COSTS, ...costs };
  const syms = Object.keys(market), ptr = {}, sp = {}, fp = {}, last = {};
  let wallet = L.equity, peak = L.equity, dayKey = -1, dayStart = L.equity, blockedDay = -1, killed = null, maxDD = 0;
  const open = new Map(), trades = [], curve = [], skipped = {};
  const skip = why => { skipped[why] = (skipped[why] ?? 0) + 1; };
  for (const s of syms) { ptr[s] = 0; sp[s] = 0; fp[s] = 0; }
  let t0 = Infinity, t1 = -Infinity;
  for (const s of syms) { const b = market[s].b5; if (b.t.length) { t0 = Math.min(t0, b.t[0]); t1 = Math.max(t1, b.t.at(-1)); } }

  const unreal = () => { let u = 0; for (const p of open.values()) u += (last[p.symbol] - p.entry) * p.qty * p.dir; return u; };
  const equity = () => wallet + unreal();
  const fill = (px, dir, slip) => px * (1 + dir * slip);   // dir = +1 buying, -1 selling

  function closePart(p, qty, px, t, reason) {
    const fee = px * qty * K.fee, gross = (px - p.entry) * qty * p.dir;
    wallet += gross - fee;
    p.fees += fee; p.pnl += gross - fee; p.qty -= qty;
    if (p.qty <= p.qty0 * 1e-9) {
      open.delete(p.symbol);
      trades.push({ symbol: p.symbol, side: p.dir > 0 ? 'LONG' : 'SHORT', setup: p.setup, opened: p.t, closed: t, entry: p.entry, exit: px, qty: p.qty0, pnl: p.pnl, fees: p.fees, funding: p.funding, r: p.pnl / p.risk, reason, hours: (t - p.t) / 36e5, confidence: p.confidence });
    }
  }

  for (let t = t0; t <= t1; t += M5) {
    const day = Math.floor(t / DAY);
    if (day !== dayKey) { dayKey = day; dayStart = equity(); }
    for (const s of syms) {
      const b = market[s].b5; let i = ptr[s];
      while (i < b.t.length && b.t[i] < t) i++;
      ptr[s] = i;
      if (b.t[i] !== t) continue;
      const o = b.o[i], h = b.h[i], lo = b.l[i], c = b.c[i];
      let p = open.get(s);
      // Funding at 00:00, 08:00 and 16:00 UTC: longs pay a positive rate, shorts receive it.
      const fund = market[s].funding;
      while (fp[s] < fund.length && fund[fp[s]].t < t) fp[s]++;
      while (fp[s] < fund.length && fund[fp[s]].t < t + M5) {
        if (p) { const pay = fund[fp[s]].rate * p.qty * o * p.dir; wallet -= pay; p.funding += pay; p.pnl -= pay; }
        fp[s]++;
      }
      // Entry at this candle's open for a signal decided at the previous close.
      const list = signals[s] ?? [];
      while (sp[s] < list.length && list[sp[s]].t < t) sp[s]++;
      if (!p && sp[s] < list.length && list[sp[s]].t === t) {
        const sig = list[sp[s]], dir = sig.direction === 'LONG' ? 1 : -1, eq = equity();
        const entry = fill(o, dir, K.slip), dist = Math.abs(entry - sig.stop), used = [...open.values()].reduce((a, q) => a + q.entry * q.qty / L.leverage, 0);
        const openRisk = [...open.values()].reduce((a, q) => a + q.riskNow, 0);
        let why = '';
        if (killed) why = 'drawdown kill switch';
        else if (blockedDay === day) why = 'daily loss limit';
        else if (open.size >= L.maxPositions) why = 'max open positions';
        else if (dir * (entry - sig.stop) <= 0) why = 'price gapped through the stop';
        const qty = why ? 0 : positionSize({ equity: eq, riskPct: L.riskPct * (sig.size ?? 1), entry, stop: sig.stop, leverage: L.leverage, available: eq - used, fee: K.fee });
        if (!why && !qty) why = 'size below minimum';
        else if (!why && qty * entry < L.minNotional) why = 'below dust floor';
        else if (!why && (openRisk + qty * dist) / eq * 100 > L.maxTotalRisk) why = 'total open risk limit';
        else if (!why && !liquidationSafe({ entry, stop: sig.stop, leverage: L.leverage })) why = 'stop is beyond the liquidation buffer';
        if (why) skip(why);
        else {
          const fee = entry * qty * K.fee;
          wallet -= fee;
          p = { symbol: s, dir, entry, qty, qty0: qty, stop: sig.stop, hard: sig.stop, tp1: sig.tp1, tp2: sig.tp2, risk: qty * dist, riskNow: qty * dist, atr: sig.atr, exits: sig.exits, best: entry, t, fees: fee, pnl: -fee, funding: 0, banked: false, setup: sig.setup, confidence: sig.confidence };
          open.set(s, p);
        }
      }
      if (p) {
        const long = p.dir > 0;
        // Stop (hard or moved), with a gap filling at the open.
        if (long ? lo <= p.stop : h >= p.stop) {
          const px = long ? Math.min(p.stop, o) : Math.max(p.stop, o);
          closePart(p, p.qty, fill(px, -p.dir, K.stopSlip), t, p.stop === p.hard ? 'stop' : 'trailing stop');
        } else {
          if (!p.banked && p.tp1 && (long ? h >= p.tp1 : lo <= p.tp1)) {
            closePart(p, p.qty / 2, fill(p.tp1, -p.dir, K.slip), t, 'tp1');
            p.banked = true; p.riskNow = 0;
            if (p.exits?.breakeven) { const be = p.entry * (1 + p.dir * 2 * K.fee); p.stop = long ? Math.max(p.stop, be) : Math.min(p.stop, be); }
          }
          if (open.has(s) && (long ? h >= p.tp2 : lo <= p.tp2)) closePart(p, p.qty, fill(p.tp2, -p.dir, K.slip), t, 'target');
          else if (open.has(s) && p.exits?.maxHoldMs && !p.banked && t + M5 - p.t >= p.exits.maxHoldMs) closePart(p, p.qty, fill(c, -p.dir, K.stopSlip), t + M5, 'time');
          else if (open.has(s)) {
            p.best = long ? Math.max(p.best, h) : Math.min(p.best, lo);
            // The trail starts once half is banked (or at once with trailFromStart), and only ever tightens. It applies from the next candle.
            if (p.exits?.trail && (p.banked || p.exits.trailFromStart) && p.atr) { const tr = p.best - p.dir * p.exits.trail * p.atr; p.stop = long ? Math.max(p.stop, tr) : Math.min(p.stop, tr); }
          }
        }
      }
      last[s] = c;
    }
    const eq = equity();
    peak = Math.max(peak, eq); maxDD = Math.max(maxDD, (peak - eq) / peak);
    if (L.dailyLoss && blockedDay !== dayKey && eq <= dayStart * (1 - L.dailyLoss / 100)) blockedDay = dayKey;
    if (L.maxDrawdown && !killed && (peak - eq) / peak * 100 >= L.maxDrawdown) killed = t;
    if ((t + M5) % 36e5 === 0) curve.push([t + M5, eq]);
  }
  for (const p of [...open.values()]) closePart(p, p.qty, last[p.symbol], t1 + M5, 'end of test');
  return { trades, curve, skipped, killedAt: killed, start: t0, end: t1 + M5, startEquity: L.equity };
}
