import test from 'node:test';
import assert from 'node:assert/strict';
import { due, message, runRenewals } from '../ops/renewals.js';
import { loadPlans } from '../billing.js';

const DAY = 864e5, opts = { grace: 7 * DAY, remindDays: 3 };
const renews = '2027-02-01T00:00:00.000Z', R = Date.parse(renews);
const acct = over => ({ _id: 'a@b.com', plan: 'pro', planStatus: 'active', planRenews: renews, renewal: 'manual', autoRenew: true, reminders: [], ...over });

test('each renewal step happens once, at the right time', () => {
  assert.equal(due(acct(), R - 5 * DAY, opts), null, 'too early');
  assert.equal(due(acct(), R - 2 * DAY, opts).event, 'soon');
  assert.equal(due(acct({ reminders: [`2027-02-01:soon`] }), R - 1 * DAY, opts), null, 'not twice');
  assert.deepEqual(due(acct({ reminders: ['2027-02-01:soon'] }), R + 3600e3, opts), { event: 'due', status: 'past_due', key: '2027-02-01:due' });
  assert.equal(due(acct({ reminders: ['2027-02-01:soon', '2027-02-01:due'] }), R + 5.5 * DAY, opts).event, 'grace');
  assert.deepEqual(due(acct({ planStatus: 'past_due' }), R + 7 * DAY, opts), { event: 'ended', status: 'lapsed', key: '2027-02-01:ended' });
  assert.deepEqual(due(acct({ autoRenew: false }), R + 60e3, opts), { event: 'ended', status: 'canceled', key: '2027-02-01:ended' }, 'a cancelled plan ends on its date, with no grace');
  assert.equal(due(acct({ planStatus: 'lapsed' }), R + 9 * DAY, opts), null, 'already ended');
  // A card subscription gets a day for Safepay to charge before it is marked late.
  assert.equal(due(acct({ renewal: 'auto', reminders: ['2027-02-01:soon'] }), R + 3600e3, opts).status, 'active');
});

test('the emails say what happens next and never ask for card details', () => {
  loadPlans();
  process.env.PKR_PER_USD = '280'; process.env.WEB_URL = 'https://app.example.com';
  const plan = { id: 'pro', name: 'Pro', price: 17 };
  const manual = message('soon', acct(), plan, { ...opts, now: R - 2 * DAY });
  assert.match(manual.text, /pay \$17 \(about Rs 4,760 with JazzCash or Easypaisa\)/);
  assert.match(manual.text, /not charged automatically/);
  assert.match(manual.text, /https:\/\/app\.example\.com\/settings\?tab=plan&plan=pro/);
  assert.match(message('soon', acct({ renewal: 'auto' }), plan, { ...opts, now: R - 2 * DAY }).text, /Safepay will charge your saved card \$17/);
  assert.match(message('soon', acct({ autoRenew: false }), plan, { ...opts, now: R - 2 * DAY }).subject, /ends on/);
  assert.equal(message('due', acct({ autoRenew: false }), plan, { ...opts, now: R }), null);
  for (const e of ['soon', 'due', 'grace', 'ended']) assert.match(message(e, acct(), plan, { ...opts, now: R }).text, /never asks for card numbers/);
});

test('the hourly run records the step before sending, so nothing is sent twice', async () => {
  process.env.BILLING_ENABLED = 'true';
  const rows = [acct(), acct({ _id: 'c@d.com', plan: null }), acct({ _id: 'e@f.com', planRenews: '2027-06-01T00:00:00.000Z' })];
  const users = { find: () => ({ toArray: async () => structuredClone(rows) }), updateOne: async (q, u) => Object.assign(rows.find(r => r._id === q._id), u.$set) };
  const sent = [];
  const send = async m => { sent.push(m); return { sent: true }; };
  assert.deepEqual(await runRenewals({ users, send, now: R - 2 * DAY }), { checked: 2, sent: 1 });
  assert.deepEqual(await runRenewals({ users, send, now: R - 1 * DAY }), { checked: 2, sent: 0 });
  await runRenewals({ users, send, now: R + 8 * DAY });
  assert.equal(rows[0].planStatus, 'lapsed');
  assert.deepEqual(sent.map(m => m.to), ['a@b.com', 'a@b.com']);
  delete process.env.BILLING_ENABLED;
  assert.deepEqual(await runRenewals({ users, send, now: R }), { checked: 0, sent: 0 }, 'billing off: no emails');
});
