// Guards from compliance/ that apply to market entries. Exits are never blocked.
const sent = {};
// Unfilled ratio over the last 10 minutes: blocks new entries above 0.70 once 10 orders finished.
let orders = [];
export const record = (ordered, executed, now = Date.now(), user = '') => orders.push({ user, t: now, ordered, executed: Math.min(executed, ordered) });
export function ufr(now = Date.now(), user = '') {
  orders = orders.filter(o => o.t > now - 6e5);
  const mine = orders.filter(o => o.user === user), total = mine.reduce((a, o) => a + o.ordered, 0);
  return mine.length < 10 || !total ? 0 : 1 - mine.reduce((a, o) => a + o.executed, 0) / total;
}
export function checkEntry(s, symbol, notional, now = Date.now()) {
  if (s.halted) return `halted: ${s.halted}`;
  if (s.halts[symbol]) return `${symbol} halted: ${s.halts[symbol]}`;
  if (ufr(now, s._id ?? '') > 0.7) return 'unfilled order ratio too high';
  if (notional < 50) return 'below the 50 USDT dust floor';
  const id = `${s._id}:${symbol}`;
  sent[id] = (sent[id] ?? []).filter(t => t > now - 10000);
  if (sent[id].length >= 6) return 'order velocity limit';
  sent[id].push(now);
  return '';
}
export function handleError(s, symbol, e) {
  if ([-2015, -4108, -2017].includes(e.code) || e.status === 451) s.halted = e.message;
  else if (e.code === -4400) s.halts[symbol] = 'exchange allows reduce-only orders';
}
