import test from 'node:test';
import assert from 'node:assert/strict';
import { queue, compose, deliver, setTransport, resetAlertHistory, alertsConfigured } from '../alerts.js';
import { fresh, close, riskAlerts } from '../engine.js';

// A fake SMTP transport: it records mail instead of sending it. No real email leaves the machine in these tests.
const sent = [];
setTransport(async () => ({ sendMail: async m => { sent.push(m); return { messageId: 'fake' }; } }));
const env = (o) => { for (const [k, v] of Object.entries(o)) v === undefined ? delete process.env[k] : process.env[k] = v; };
const on = () => env({ ALERTS_ENABLED: 'true', SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'bot@example.com', ALERTS_PER_HOUR: '3', WEB_URL: 'https://app.example.com' });
const account = (opts = {}) => { const s = fresh(); Object.assign(s.settings, opts); return s; };

test('nothing is queued unless the user turned that alert type on', () => {
  const s = account();
  assert.equal(queue(s, 'signal', 'Long BTCUSDT'), false);
  assert.equal(s.outbox, undefined);
  s.settings.alert_signals = true;
  assert.equal(queue(s, 'signal', 'Long BTCUSDT'), true);
  assert.equal(queue(s, 'exit', 'closed'), false, 'exits stay off while alert_exits is off');
  assert.equal(queue(s, 'unknown', 'x'), false);
  assert.equal(s.outbox.length, 1);
  for (let i = 0; i < 80; i++) queue(s, 'signal', `line ${i}`);
  assert.equal(s.outbox.length, 50, 'the outbox keeps only the latest 50 lines');
});

test('a digest groups lines, puts safety first and carries no secrets', () => {
  on();
  process.env.SMTP_PASS = 'super-secret-app-password';
  const { subject, text } = compose([{ kind: 'signal', line: 'Long ETHUSDT' }, { kind: 'risk', line: 'Daily loss limit reached' }, { kind: 'exit', line: 'Short SOLUSDT closed by stop' }], 'demo');
  assert.match(subject, /Testnet.*safety limit/);
  assert.ok(text.indexOf('Safety') < text.indexOf('Closed trades') && text.indexOf('Closed trades') < text.indexOf('New signals'));
  assert.ok(!text.includes('super-secret-app-password'));
  assert.match(text, /never sends API keys, passwords or sign-in codes/);
  assert.match(text, /https:\/\/app\.example\.com/);
  process.env.WEB_URL = 'http://insecure.example.com';
  assert.ok(!compose([{ kind: 'signal', line: 'x' }]).text.includes('insecure'), 'only an https link is included');
  delete process.env.SMTP_PASS;
});

test('delivery needs server setup, respects the hourly limit and never throws', async () => {
  resetAlertHistory(); sent.length = 0;
  env({ ALERTS_ENABLED: undefined });
  assert.equal(alertsConfigured(), false);
  assert.deepEqual(await deliver('me@x.com', [{ kind: 'risk', line: 'x' }], 'paper'), { sent: false, reason: 'alerts are not configured on the server' });
  assert.equal(sent.length, 0);
  on();
  assert.equal((await deliver('not-an-email', [{ kind: 'risk', line: 'x' }], 'paper')).sent, false);
  assert.equal((await deliver('me@x.com', [], 'paper')).sent, false);
  const t = Date.now();
  for (let i = 0; i < 3; i++) assert.equal((await deliver('me@x.com', [{ kind: 'signal', line: `s${i}` }], 'paper', t + i)).sent, true);
  assert.deepEqual(await deliver('me@x.com', [{ kind: 'signal', line: 's4' }], 'paper', t + 10), { sent: false, reason: 'hourly email limit reached' });
  assert.equal((await deliver('me@x.com', [{ kind: 'signal', line: 's5' }], 'paper', t + 36e5 + 10)).sent, true, 'the limit resets after an hour');
  assert.equal(sent.length, 4);
  assert.equal(sent[0].to, 'me@x.com');
  assert.equal(sent[0].from, 'bot@example.com');
  setTransport(async () => ({ sendMail: async () => { throw new Error('535 auth failed'); } }));
  assert.deepEqual(await deliver('other@x.com', [{ kind: 'risk', line: 'x' }], 'paper'), { sent: false, reason: 'the SMTP server refused the email' });
  setTransport(async () => ({ sendMail: async m => { sent.push(m); } }));
});

test('the engine queues an exit when a position closes, and one safety alert per trip', () => {
  const s = account({ alert_exits: true, alert_risk: true });
  const p = { id: 1, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01, entry: 60000, mark: 60000, stop: 59000, tp: 63000, risk: 10, leverage: 5, setup: 'Breakout', opened: new Date().toISOString() };
  s.positions.push(p);
  close(s, p, 59000, 'stop');
  assert.equal(s.outbox.length, 1);
  assert.equal(s.outbox[0].kind, 'exit');
  assert.match(s.outbox[0].line, /Long BTCUSDT closed by stop at 59000\.00: -1\d\.\d\d USDT/);
  s.kill = 'drawdown 15% reached';
  riskAlerts(s); riskAlerts(s);
  assert.equal(s.outbox.filter(i => i.kind === 'risk').length, 1, 'a limit that stays tripped is emailed once');
  s.kill = ''; riskAlerts(s);
  s.kill = 'drawdown 15% reached'; riskAlerts(s);
  assert.equal(s.outbox.filter(i => i.kind === 'risk').length, 2, 'a new trip after a reset is emailed again');
});
