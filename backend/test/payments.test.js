import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadPlans, publicPlans, setProviderList } from '../billing.js';
import { enabledProviders, startPayment, settle, handleReturn, handleSafepayWebhook } from '../payments/index.js';
import * as jazzcash from '../payments/jazzcash.js';
import * as easypaisa from '../payments/easypaisa.js';

// Test credentials only. Nothing here talks to a real provider: fetch is replaced in every call that would.
Object.assign(process.env, {
  ENGINE_PUBLIC_URL: 'https://engine.example.com', WEB_URL: 'https://app.example.com',
  JAZZCASH_MERCHANT_ID: 'MC00000', JAZZCASH_PASSWORD: 'test-pass', JAZZCASH_INTEGRITY_SALT: 'test-salt',
  EASYPAISA_STORE_ID: '1234', EASYPAISA_HASH_KEY: '0123456789ABCDEF', EASYPAISA_USERNAME: 'u', EASYPAISA_PASSWORD: 'p', EASYPAISA_ACCOUNT_NUM: '999',
  SAFEPAY_API_KEY: 'sec_test_key', SAFEPAY_SECRET_KEY: 'test-secret', SAFEPAY_WEBHOOK_SECRET: 'hook-secret',
  PKR_PER_USD: '280',
});
delete process.env.SAFEPAY_PLAN_PRO;
delete process.env.PAYMENTS_MODE;
const shipped = JSON.parse(readFileSync(new URL('../plans.json', import.meta.url), 'utf8'));
shipped.plans[2].price = null;   // only inside this test: a plan without a price
loadPlans(JSON.stringify(shipped));
setProviderList(enabledProviders);

function memory() {
  const rows = [];
  const match = (d, q) => Object.entries(q).every(([k, v]) => d[k] === v);
  return { rows,
    insertOne: async d => { rows.push(structuredClone(d)); },
    findOne: async q => structuredClone(rows.find(d => match(d, q)) ?? null),
    updateOne: async (q, u, o) => { let d = rows.find(x => match(x, q)); if (!d && o?.upsert) rows.push(d = { _id: q._id }); if (d) Object.assign(d, u.$set); },
    findOneAndUpdate: async (q, u) => { const d = rows.find(x => match(x, q)); if (!d) return null; const before = structuredClone(d); Object.assign(d, u.$set); return before; },
  };
}

test('only providers with credentials and an https callback address are offered, in sandbox by default', () => {
  assert.deepEqual(enabledProviders().map(p => [p.id, p.currency]), [['safepay', 'USD'], ['jazzcash', 'PKR'], ['easypaisa', 'PKR']]);
  const rate = process.env.PKR_PER_USD; delete process.env.PKR_PER_USD;
  assert.deepEqual(enabledProviders().map(p => p.id), ['safepay'], 'no rupee rate, no JazzCash or Easypaisa');
  process.env.PKR_PER_USD = rate;
  assert.equal(publicPlans().plans.find(p => p.id === 'pro').purchasable, true);
  assert.equal(publicPlans().plans.find(p => p.id === 'elite').purchasable, false, 'a plan with no price cannot be bought');
  const saved = process.env.ENGINE_PUBLIC_URL; process.env.ENGINE_PUBLIC_URL = 'http://engine.example.com';
  assert.deepEqual(enabledProviders(), [], 'no plain-http callbacks');
  process.env.ENGINE_PUBLIC_URL = saved;
});

test('JazzCash: the request is signed, the return is checked, and tampering is refused', async () => {
  const orders = memory(), users = memory();
  const r = await startPayment(orders, { email: 'a@b.com', planId: 'pro', provider: 'jazzcash' });
  assert.match(r.form.action, /^https:\/\/sandbox\.jazzcash\.com\.pk\//);
  assert.equal(r.form.fields.pp_Amount, '476000', '$17 at 280 rupees, in paisa');
  assert.deepEqual([orders.rows[0].amount, orders.rows[0].currency, orders.rows[0].price, orders.rows[0].rate], [4760, 'PKR', 17, 280]);
  assert.equal(r.form.fields.pp_SecureHash, jazzcash.secureHash(r.form.fields, 'test-salt'));
  assert.match(r.form.fields.pp_TxnRefNo, /^QV\d{17}$/);
  assert.ok(r.form.fields.pp_TxnRefNo.length <= 20);
  const back = { pp_TxnRefNo: r.orderId, pp_Amount: '476000', pp_ResponseCode: '000', pp_ResponseMessage: 'Thank you', pp_RetreivalReferenceNo: 'R1' };
  back.pp_SecureHash = jazzcash.secureHash(back, 'test-salt');
  const forged = { ...back, pp_Amount: '100' };
  assert.match((await handleReturn('jazzcash', forged, { orders, users })).redirect, /payment=failed/);
  assert.equal(orders.rows[0].status, 'pending', 'a forged return changes nothing');
  assert.match((await handleReturn('jazzcash', back, { orders, users })).redirect, /payment=ok&plan=pro/);
  assert.equal(users.rows[0].plan, 'pro'); assert.equal(users.rows[0].planStatus, 'active');
  assert.match((await handleReturn('jazzcash', back, { orders, users })).redirect, /payment=ok/, 'a repeated return is harmless');
});

test('Easypaisa: encrypted request, confirm step, and the result comes from the inquiry API', async () => {
  const orders = memory(), users = memory();
  const r = await startPayment(orders, { email: 'a@b.com', planId: 'pro', provider: 'easypaisa' });
  assert.match(r.form.action, /easypaystg\.easypaisa\.com\.pk\/easypay\/Index\.jsf$/);
  const d = createDecipheriv('aes-128-ecb', Buffer.from('0123456789ABCDEF'), null);
  const plain = Buffer.concat([d.update(Buffer.from(r.form.fields.merchantHashedReq, 'base64')), d.final()]).toString();
  assert.match(plain, /^amount=4760\.0&autoRedirect=1&expiryDate=\d{8} \d{6}&orderRefNum=QV\d+&paymentMethod=MA_PAYMENT_METHOD&postBackURL=https:\/\/engine\.example\.com\/api\/pay\/easypaisa\/return&storeId=1234$/);
  const step2 = await handleReturn('easypaisa', { auth_token: 'tok"<x' }, { orders, users });
  assert.match(step2.html, /Confirm\.jsf/); assert.ok(!step2.html.includes('tok"<x'), 'the token is escaped in the page');
  // The redirect says success, but the inquiry says unpaid: nothing is granted.
  const unpaid = async () => ({ ok: true, json: async () => ({ responseCode: '0000', transactionStatus: 'FAILED', transactionAmount: '4760' }) });
  assert.match((await handleReturn('easypaisa', { status: '0000', orderRefNumber: r.orderId }, { orders, users, fetchImpl: unpaid })).redirect, /failed/);
  assert.equal(users.rows.length, 0);
  orders.rows[0].status = 'pending';
  let sent;
  const paid = async (url, opt) => { sent = { url, opt }; return { ok: true, json: async () => ({ responseCode: '0000', transactionStatus: 'PAID', transactionAmount: '4760.0', transactionId: 'E9' }) }; };
  assert.match((await handleReturn('easypaisa', { status: '0000', orderRefNumber: r.orderId }, { orders, users, fetchImpl: paid })).redirect, /payment=ok/);
  assert.match(sent.url, /inquire-transaction$/); assert.equal(sent.opt.headers.Credentials, Buffer.from('u:p').toString('base64'));
  assert.equal(users.rows[0].plan, 'pro');
});

test('Safepay: session created server side, status from the reporter API, signed webhook', async () => {
  const orders = memory(), users = memory();
  const calls = [];
  const fake = async (url, opt) => {
    calls.push(url);
    if (url.endsWith('/order/payments/v3/')) return { ok: true, json: async () => ({ data: { tracker: { token: 'track_1234abcd-0000' } } }) };
    if (url.endsWith('/client/passport/v1/token')) return { ok: true, json: async () => ({ data: 'tbt_x' }) };
    return { ok: true, json: async () => ({ data: { tracker: { state: 'TRACKER_ENDED' } } }) };
  };
  globalThis.fetch = fake;
  const r = await startPayment(orders, { email: 'a@b.com', planId: 'pro', provider: 'safepay' });
  assert.match(r.url, /^https:\/\/sandbox\.api\.getsafepay\.com\/embedded\/\?environment=sandbox&tracker=track_1234abcd-0000&tbt=tbt_x/);
  assert.equal(orders.rows[0].tracker, 'track_1234abcd-0000');
  assert.match((await handleReturn('safepay', { order: r.orderId, tracker: 'track_other-000000' }, { orders, users, fetchImpl: fake })).redirect, /failed/, 'a tracker from another order is refused');
  const body = { type: 'payment.succeeded', data: { tracker: { token: 'track_1234abcd-0000' }, metadata: { order_id: r.orderId } } }, raw = Buffer.from(JSON.stringify(body));
  assert.equal((await handleSafepayWebhook({ 'x-sfpy-signature': 'nope' }, raw, body, { orders, users, fetchImpl: fake })).status, 401);
  const sig = createHmac('sha512', 'hook-secret').update(raw).digest('hex');
  assert.deepEqual(await handleSafepayWebhook({ 'x-sfpy-signature': sig }, raw, body, { orders, users, fetchImpl: fake }), { status: 200, result: 'paid' });
  assert.equal(users.rows[0].plan, 'pro');
  assert.match((await handleReturn('safepay', { order: r.orderId, tracker: 'track_1234abcd-0000' }, { orders, users, fetchImpl: fake })).redirect, /payment=ok/, 'the redirect after the webhook is a no-op');
});

test('settlement refuses a wrong amount and extends an active plan', async () => {
  const orders = memory(), users = memory();
  const order = { _id: 'QV1', user: 'a@b.com', plan: 'pro', planName: 'Pro', provider: 'jazzcash', amount: 4760, status: 'pending' };
  await orders.insertOne(order);
  assert.equal(await settle(orders, users, order, { ok: true, amountMinor: 100 }), 'amount mismatch');
  assert.equal(orders.rows[0].status, 'review');
  const later = new Date(Date.now() + 10 * 864e5).toISOString();
  await users.updateOne({ _id: 'a@b.com' }, { $set: { plan: 'pro', planStatus: 'active', planRenews: later } }, { upsert: true });
  await orders.insertOne({ ...order, _id: 'QV2' });
  assert.equal(await settle(orders, users, { ...order, _id: 'QV2' }, { ok: true, amountMinor: 476000 }), 'paid');
  assert.ok(Date.parse(users.rows[0].planRenews) > Date.parse(later) + 30 * 864e5, 'the new period starts where the old one ends');
  await assert.rejects(startPayment(orders, { email: 'a@b.com', planId: 'elite', provider: 'jazzcash' }), /cannot be bought/);
  await assert.rejects(startPayment(orders, { email: 'a@b.com', planId: 'pro', provider: 'paypal' }), /not available/);
});

test('Safepay cards renew automatically through a Safepay subscription', async () => {
  process.env.SAFEPAY_PLAN_PRO = 'plan_pro_test';
  const orders = memory(), users = memory(), events = [];
  const fake = async url => ({ ok: true, json: async () => (url.endsWith('/client/passport/v1/token') ? { data: 'tbt_sub' } : {}) });
  globalThis.fetch = fake;
  assert.deepEqual(enabledProviders().find(p => p.id === 'safepay').autoRenewPlans, ['pro']);
  const r = await startPayment(orders, { email: 'a@b.com', planId: 'pro', provider: 'safepay' });
  assert.match(r.url, /^https:\/\/sandbox\.api\.getsafepay\.com\/checkout\/auth\/login\?plan_id=plan_pro_test&auth_token=tbt_sub&env=sandbox/);
  assert.match(r.url, new RegExp(`reference=${r.orderId}`));
  assert.equal(orders.rows[0].kind, 'subscription');
  const send = async body => { const raw = Buffer.from(JSON.stringify(body)); return handleSafepayWebhook({ 'x-sfpy-signature': createHmac('sha512', 'hook-secret').update(raw).digest('hex') }, raw, body, { orders, users, onEvent: async e => events.push(e), now: Date.parse('2027-01-01T00:00:00Z') }); };
  assert.equal((await send({ type: 'subscription.created', data: { id: 'sub_1', reference: r.orderId } })).result, 'unknown subscription', 'no account, nothing changes');
  users.rows.push({ _id: 'a@b.com' });
  await send({ type: 'subscription.created', data: { id: 'sub_1', reference: r.orderId, n: 2 } });
  assert.equal((await send({ type: 'subscription.payment.succeeded', data: { id: 'sub_1', reference: r.orderId } })).result, 'paid');
  const u = () => users.rows.find(x => x._id === 'a@b.com');
  assert.deepEqual([u().plan, u().renewal, u().safepaySub], ['pro', 'auto', 'sub_1']);
  const first = Date.parse(u().planRenews);
  const renewal = { type: 'subscription.payment.succeeded', data: { id: 'sub_1', invoice: 'inv_2' } };
  assert.equal((await send(renewal)).result, 'renewed');
  assert.equal((await send(renewal)).result, 'duplicate', 'a repeated webhook does not add a second month');
  assert.ok(Date.parse(u().planRenews) - first >= 30 * 864e5, 'the renewal adds a period after the first one');
  assert.equal((await send({ type: 'subscription.payment.failed', data: { id: 'sub_1', attempt: 1 } })).result, 'past due');
  assert.equal(u().planStatus, 'past_due');
  assert.equal((await send({ type: 'subscription.canceled', data: { id: 'sub_1' } })).result, 'canceled');
  assert.deepEqual([u().renewal, u().safepaySub], ['manual', null]);
  assert.deepEqual(events, ['renewed', 'card-failed', 'sub-ended']);
  delete process.env.SAFEPAY_PLAN_PRO;
});
