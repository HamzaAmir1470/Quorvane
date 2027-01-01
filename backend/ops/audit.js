// Audit log: who changed what and when, for trades, settings, API keys, mode and safety actions.
// Entries are queued on the account during a change and written to the "audit" collection after the account is saved.
// Never put a key, secret, password or code in an entry: only labels, symbols, prices and setting values.
const KINDS = new Set(['trade', 'settings', 'keys', 'mode', 'trading', 'risk', 'account', 'billing']);
export function audit(s, kind, action, detail = {}) {
  if (!KINDS.has(kind)) throw new Error(`unknown audit kind ${kind}`);
  (s.pendingAudit ??= []).push({ kind, action: String(action).slice(0, 200), detail, at: new Date() });
}
// Removes the queued entries from the account and returns them stamped with the user and mode.
export function drain(s) {
  const out = (s.pendingAudit ?? []).map(e => ({ ...e, user: s._id, mode: s.mode }));
  delete s.pendingAudit;
  return out;
}
// Settings changes as "field: old → new", for the keys that really changed.
export function diff(before, after) {
  return Object.keys(after).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map(k => ({ field: k, from: before[k] ?? null, to: after[k] }));
}
export const AUDIT_KINDS = [...KINDS];
