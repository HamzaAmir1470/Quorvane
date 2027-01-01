// Email alerts over SMTP. Users opt in per type in Settings > Email alerts. The engine only queues lines on the account
// state (s.outbox); the API sends them after the account is saved, as one digest email per account per cycle.
// Mail never contains API keys, passwords, codes or anything from the vault: only pair, side, prices and results.
const KINDS = { signal: 'alert_signals', open: 'alert_trades', exit: 'alert_exits', risk: 'alert_risk' };
const TITLES = { risk: 'Safety', exit: 'Closed trades', open: 'New trades', signal: 'New signals' };
const MODE = { paper: 'Paper', demo: 'Testnet', live: 'LIVE' };
export const alertsConfigured = () => process.env.ALERTS_ENABLED === 'true' && !!process.env.SMTP_HOST;
const perHour = () => Math.max(1, Math.min(60, +process.env.ALERTS_PER_HOUR || 12));

// Adds one line to the account's outbox if the user turned that alert type on.
export function queue(s, kind, line) {
  if (!KINDS[kind] || !s.settings?.[KINDS[kind]]) return false;
  s.outbox = [...(s.outbox ?? []), { kind, line: String(line).slice(0, 300), at: new Date().toISOString() }].slice(-50);
  return true;
}
const num = x => x == null || !Number.isFinite(+x) ? '-' : Math.abs(x) >= 1000 ? (+x).toFixed(2) : (+x).toPrecision(5);
export const fmt = { num, side: s => s === 'LONG' ? 'Long' : 'Short' };

export function compose(items, mode = 'paper') {
  const kinds = Object.keys(TITLES).filter(k => items.some(i => i.kind === k));
  const label = MODE[mode] ?? mode;
  const subject = kinds[0] === 'risk' ? `Quorvane (${label}): safety limit reached` : `Quorvane (${label}): ${items.length} update${items.length > 1 ? 's' : ''}`;
  const body = kinds.map(k => `${TITLES[k]}\n${items.filter(i => i.kind === k).map(i => `- ${i.line}`).join('\n')}`).join('\n\n');
  const link = /^https:\/\//.test(process.env.WEB_URL ?? '') ? `\nOpen Quorvane: ${process.env.WEB_URL}\n` : '';
  const text = `Account mode: ${label}\n\n${body}\n${link}\nYou get these emails because you turned on email alerts in Settings > Email alerts. Turn them off there at any time.\nQuorvane never sends API keys, passwords or sign-in codes by email. Trading involves risk of loss.`;
  return { subject, text };
}

let makeTransport = async () => {
  const { default: nodemailer } = await import('nodemailer');
  return nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: +process.env.SMTP_PORT === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
};
export const setTransport = f => { makeTransport = f; };   // tests use a fake transport, so no real email is sent
const history = new Map();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Sends one plain-text email through SMTP. Rate limited per recipient and bucket. Returns { sent, reason }. Never throws.
export async function sendMail({ to, subject, text, bucket = 'alerts', perHour: limit = perHour(), now = Date.now() }) {
  if (!process.env.SMTP_HOST) return { sent: false, reason: 'SMTP is not configured on the server' };
  if (!EMAIL.test(to ?? '')) return { sent: false, reason: 'no email address' };
  const id = `${bucket}:${to}`, recent = (history.get(id) ?? []).filter(t => t > now - 36e5);
  if (recent.length >= limit) { history.set(id, recent); return { sent: false, reason: 'hourly email limit reached' }; }
  try {
    await (await makeTransport()).sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
    history.set(id, [...recent, now]);
    return { sent: true };
  } catch (e) {
    console.error(JSON.stringify({ time: new Date().toISOString(), level: 'error', msg: 'email failed', bucket, error: e.message }));
    return { sent: false, reason: 'the SMTP server refused the email' };
  }
}

// Sends the queued alert lines as one email.
export async function deliver(email, items, mode, now = Date.now()) {
  if (!items?.length) return { sent: false, reason: 'nothing to send' };
  if (!alertsConfigured()) return { sent: false, reason: 'alerts are not configured on the server' };
  const { subject, text } = compose(items, mode);
  return sendMail({ to: email, subject, text, now });
}
export const resetAlertHistory = () => history.clear();
