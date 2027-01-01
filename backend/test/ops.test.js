import test from 'node:test';
import assert from 'node:assert/strict';
import { log, captureLogs, redact, userRef } from '../ops/log.js';
import { cycleResult, serverError, readiness, resetMonitor } from '../ops/monitor.js';
import { setTransport, resetAlertHistory } from '../alerts.js';
import { audit, drain, diff } from '../ops/audit.js';
import { fresh } from '../engine.js';

const mail = [];
setTransport(async () => ({ sendMail: async m => { mail.push(m); } }));   // fake SMTP: nothing leaves the machine

test('logs are JSON lines with secrets redacted and no email addresses', () => {
  const previousLogLevel = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'info';
  const lines = []; captureLogs(e => lines.push(e));
  log.info('saved', { api_key: 'abc', nested: { password: 'p', SMTP_PASS: 'x', authorization: 'Bearer t' }, user: userRef('Me@X.com'), n: 3 });
  log.debug('hidden by default');
  captureLogs(null);
  if (previousLogLevel === undefined) delete process.env.LOG_LEVEL;
  else process.env.LOG_LEVEL = previousLogLevel;
  assert.equal(lines.length, 1);
  assert.equal(lines[0].api_key, '[redacted]');
  assert.deepEqual(lines[0].nested, { password: '[redacted]', SMTP_PASS: '[redacted]', authorization: '[redacted]' });
  assert.equal(lines[0].user, userRef('me@x.com')); assert.equal(lines[0].user.length, 10);
  assert.equal(redact('x'.repeat(600)).length, 501);
  assert.deepEqual(redact(Object.assign(new Error('boom'), { status: 502 })), { name: 'Error', message: 'boom', status: 502 });
});

test('the owner gets one email when cycles keep failing, and one when they recover', async () => {
  resetMonitor(); resetAlertHistory(); mail.length = 0; captureLogs(() => {});
  Object.assign(process.env, { SMTP_HOST: 'smtp.example.com', OPS_ALERT_EMAIL: 'owner@example.com', OPS_FAIL_THRESHOLD: '3' });
  await cycleResult(false, 'alice@example.com: Binance timeout');
  await cycleResult(false, 'timeout');
  assert.equal(mail.length, 0);
  await cycleResult(false, 'bob@example.com: Binance timeout');
  await cycleResult(false, 'timeout');
  assert.equal(mail.length, 1, 'one email for the outage, not one per cycle');
  assert.match(mail[0].subject, /cycles failing/);
  assert.ok(!mail[0].text.includes('bob@example.com'), 'user addresses are removed from ops emails');
  assert.equal((await readiness(async () => {}, true)).ok, false, 'not ready while cycles fail');
  await cycleResult(true);
  assert.equal(mail.length, 2); assert.match(mail[1].subject, /recovered/);
  assert.equal((await readiness(async () => {}, true)).ok, true);
  assert.equal((await readiness(async () => { throw new Error('down'); }, false)).db, false);
  captureLogs(null);
});

test('many server errors in an hour send one email', async () => {
  resetMonitor(); mail.length = 0; process.env.OPS_ERROR_THRESHOLD = '5';
  const t = Date.now();
  for (let i = 0; i < 12; i++) await serverError(new Error('db'), t + i);
  assert.equal(mail.length, 1);
  delete process.env.OPS_ALERT_EMAIL;
});

test('audit entries are queued on the account and stamped when drained', () => {
  const s = fresh(); s._id = 'me@x.com';
  audit(s, 'settings', 'Changed 1 setting', { changes: diff({ risk_pct: 1, leverage: 3 }, { risk_pct: 0.5, leverage: 3 }) });
  assert.throws(() => audit(s, 'gossip', 'x'));
  const out = drain(s);
  assert.equal(out.length, 1); assert.equal(out[0].user, 'me@x.com'); assert.equal(out[0].mode, 'paper');
  assert.deepEqual(out[0].detail.changes, [{ field: 'risk_pct', from: 1, to: 0.5 }]);
  assert.equal(s.pendingAudit, undefined, 'nothing is saved on the account itself');
});
