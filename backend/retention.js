// Today's signals stay in the list. When the day ends, untraded ones are deleted and traded ones move to the archive.
const zone = () => process.env.DAY_TIMEZONE || 'Asia/Karachi';
export const dayOf = ts => new Intl.DateTimeFormat('en-CA', { timeZone: zone() }).format(new Date(ts));
export const traded = s => / trade$/.test(s.action);
export function prune(s, now = Date.now()) {
  const today = dayOf(now), old = s.signals.filter(x => dayOf(x.ts) !== today);
  s.archive = [...old.filter(traded).map(({ candles, lines, ...x }) => x), ...(s.archive ?? [])].slice(0, 1000);
  s.signals = s.signals.filter(x => dayOf(x.ts) === today);
  // Keep the database document small: charts only for traded and the newest 60 signals.
  let room = 60;
  for (const x of s.signals) if (!traded(x) && room-- <= 0) { x.candles = []; x.lines = []; }
  // A very busy day drops the oldest untraded signals first.
  let spare = s.signals.length - 500;
  for (let i = s.signals.length - 1; i >= 0 && spare > 0; i--) if (!traded(s.signals[i])) { s.signals.splice(i, 1); spare--; }
}
