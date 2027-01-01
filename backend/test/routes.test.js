import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import app, { runCycle } from '../api/index.js';

// A small in-memory stand-in for the few database calls the API makes.
const tables = {};
let databaseFailure = false;
const match = (d, q) => Object.entries(q).every(([k, v]) => v?.$lt !== undefined ? d[k] < v.$lt : v?.$ne !== undefined ? d[k] !== v.$ne : d[k] === v);
let pingOk = true;
const collection = rows => ({
  findOne: async q => {
    if (databaseFailure) throw Object.assign(new Error('Atlas unavailable'), { name: 'MongoServerSelectionError' });
    return structuredClone(rows.find(d => match(d, q)) ?? null);
  },
  find: q => ({ toArray: async () => structuredClone(rows.filter(d => match(d, q))) }),
  insertMany: async docs => { rows.push(...structuredClone(docs)); },
  createIndex: async () => 'ok',
  updateOne: async (q, u, o) => { let d = rows.find(x => match(x, q)); if (!d) { if (!o?.upsert) return; rows.push(d = { _id: q._id, ...u.$setOnInsert }); } Object.assign(d, u.$set); },
  findOneAndUpdate: async (q, u) => { const d = rows.find(x => match(x, q)); if (d) Object.assign(d, u.$set); return structuredClone(d ?? null); },
  replaceOne: async (q, doc) => { const i = rows.findIndex(x => match(x, q)); if (i >= 0) rows[i] = structuredClone(doc); },
  deleteOne: async q => { const i = rows.findIndex(x => match(x, q)); if (i >= 0) rows.splice(i, 1); },
});
MongoClient.prototype.connect = async function () { this.db = () => ({ collection: n => collection(tables[n] ??= []), command: async () => { if (!pingOk) throw new Error('down'); return { ok: 1 }; } }); return this; };
Object.assign(process.env, { LOG_LEVEL: 'silent', MONGODB_URI: 'mongodb://x/y', ENGINE_TOKEN: 't'.repeat(40), ALLOWED_EMAILS: 'me@x.com', KEY_SECRET: 'k'.repeat(40) });

test('every signed-in route answers', async () => {
  const server = app.listen(0), base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const r = await realFetch(base + path, { method, headers: { authorization: `Bearer ${'t'.repeat(40)}`, 'x-user': 'me@x.com', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return [r.status, await r.json()];
  };
  const realFetch = globalThis.fetch;
  try {
    for (const [method, path, body] of [['GET', '/api/state'], ['GET', '/api/settings'], ['GET', '/api/keys'], ['PUT', '/api/settings', { values: { tf_30m: true } }], ['POST', '/api/settings/reset', {}],
      ['POST', '/api/autotrade', { enabled: false }], ['POST', '/api/mode', { mode: 'paper' }], ['POST', '/api/flatten', {}], ['POST', '/api/resume', {}], ['POST', '/api/risk/reset', {}], ['POST', '/api/paper-balance', { amount: 500 }],
      ['PUT', '/api/keys', { mode: 'demo', key: 'a'.repeat(30), secret: 'b'.repeat(30) }]]) {
      const [status, data] = await call(method, path, body);
      assert.equal(status, 200, `${method} ${path}: ${JSON.stringify(data)}`);
    }
    assert.equal((await call('PUT', '/api/settings', { values: { leverage: 20, strategy: 'trend_pro' } }))[0], 200);
    assert.equal((await call('PUT', '/api/settings', { values: { leverage: 21 } }))[0], 400);
    assert.equal((await call('PUT', '/api/settings', { values: { strategy: 'martingale' } }))[0], 400);
    assert.ok([200, 404].includes((await call('GET', '/api/backtest'))[0]));
    assert.equal((await call('POST', '/api/paper-balance', { amount: 5 }))[0], 200);
    assert.equal((await call('POST', '/api/paper-balance', { amount: 4.99 }))[0], 400);
    assert.equal((await call('GET', '/api/signal/1/chart'))[0], 404);
    assert.equal((await call('POST', '/api/close', { symbol: 'BTCUSDT' }))[0], 400);
    const [alertStatus, alertBody] = await call('POST', '/api/alerts/test', {});
    assert.equal(alertStatus, 400, 'no email goes out while alerts are not set up');
    assert.match(alertBody.detail, /ALERTS_ENABLED/);
    const state = (await call('GET', '/api/state'))[1];
    assert.equal(state.alerts_configured, false);
    assert.equal(state.plan.id, 'elite', 'billing is off, so the account has every feature');
    assert.ok((await call('GET', '/api/settings'))[1].groups?.some(g => g.id === 'alerts'));
    tables.state.find(d => d._id === 'me@x.com').lock = Date.now() + 60_000;
    assert.deepEqual(await runCycle(), { ok: true, message: 'ok' });
    databaseFailure = true;
    const [status, response] = await call('GET', '/api/state');
    assert.equal(status, 503);
    assert.match(response.detail, /MongoDB Atlas status/);
    databaseFailure = false;
  } finally { server.close(); }
});

test('health, readiness, plans, plan limits and the audit log', async () => {
  const server = app.listen(0), base = `http://127.0.0.1:${server.address().port}`, realFetch = globalThis.fetch;
  const call = async (method, path, body, user = 'me@x.com') => {
    const r = await realFetch(base + path, { method, headers: { authorization: `Bearer ${'t'.repeat(40)}`, 'x-user': user, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return [r.status, await r.json(), r.headers];
  };
  try {
    for (const d of tables.state) d.lock = 0;   // the first test leaves a lock behind on purpose
    const [hs, health, headers] = await call('GET', '/api/health');
    assert.equal(hs, 200); assert.equal(health.ok, true); assert.ok(headers.get('x-request-id'));
    assert.equal((await call('GET', '/api/ready'))[0], 200);
    pingOk = false;
    const [rs, ready] = await call('GET', '/api/ready');
    assert.equal(rs, 503); assert.equal(ready.db, false);
    pingOk = true;
    const plans = (await call('GET', '/api/plans'))[1];
    assert.deepEqual(plans.plans.map(p => p.id), ['basic', 'pro', 'elite']);

    // Settings, mode and key changes land in the user's own audit log, without the secret.
    await call('PUT', '/api/settings', { values: { risk_pct: 0.5 } });
    await call('PUT', '/api/keys', { mode: 'demo', key: 'A'.repeat(26) + 'WXYZ', secret: 'S'.repeat(40) });
    const log = (await call('GET', '/api/audit'))[1].entries;
    assert.ok(log.some(e => e.kind === 'settings' && e.detail.changes.some(c => c.field === 'risk_pct' && c.to === 0.5)));
    assert.ok(log.some(e => e.kind === 'keys' && /ending WXYZ/.test(e.action)));
    assert.ok(!JSON.stringify(log).includes('SSSSSSSS'), 'the API secret never reaches the audit log');
    assert.ok(log.every(e => !('user' in e)));
    assert.equal((await call('GET', '/api/audit?kind=keys'))[1].entries.every(e => e.kind === 'keys'), true);
    assert.ok(tables.audit.every(e => e.user === 'me@x.com'));

    // With billing on, an account with no plan can sign in but cannot use testnet, alerts or a big scan.
    process.env.BILLING_ENABLED = 'true'; process.env.ALLOWED_EMAILS = 'me@x.com,friend@x.com';
    const [ms, mode] = await call('POST', '/api/mode', { mode: 'demo' }, 'friend@x.com');
    assert.equal(ms, 402); assert.match(mode.detail, /Testnet trading needs a plan/);
    assert.equal((await call('POST', '/api/alerts/test', {}, 'friend@x.com'))[0], 402);
    const [ps, put] = await call('PUT', '/api/settings', { values: { scan_top_n: 100 } }, 'friend@x.com');
    assert.equal(ps, 400); assert.match(put.detail.fields.scan_top_n, /needs a plan/);
    assert.equal((await call('GET', '/api/billing', undefined, 'friend@x.com'))[1].plan.id, 'none', 'Basic is paid, so an account with no payment and no trial has no plan');
    assert.equal((await call('GET', '/api/state', undefined, 'friend@x.com'))[0], 200, 'the default plan can still use the app');
    assert.equal((await call('POST', '/api/checkout', { plan: 'pro' }, 'friend@x.com'))[0], 400, 'no checkout until a price and payment link are set');
    assert.equal((await call('GET', '/api/billing'))[1].plan.id, 'elite', 'the owner keeps the top plan');
    // A signed-up account starts its 7-day Basic trial the first time it opens the app.
    tables.users.push({ _id: 'new@x.com', verified: true });
    process.env.ALLOWED_EMAILS = 'me@x.com,friend@x.com,new@x.com';
    const trial = (await call('GET', '/api/billing', undefined, 'new@x.com'))[1];
    assert.deepEqual([trial.plan.id, trial.source], ['basic', 'trial']);
    assert.ok(Date.parse(trial.trialEnds) - Date.now() > 6.9 * 864e5);
    assert.equal((await call('POST', '/api/billing/auto-renew', { enabled: false }, 'new@x.com'))[0], 400, 'nothing to cancel during a trial');
    // Cancel any time: renewal goes off, the paid time stays, and a card subscription is stopped (or the owner is asked to).
    Object.assign(tables.users.find(u => u._id === 'new@x.com'), { plan: 'pro', planStatus: 'active', planRenews: new Date(Date.now() + 20 * 864e5).toISOString(), renewal: 'auto', safepaySub: 'sub_9', autoRenew: true });
    const [cs, cancel] = await call('POST', '/api/billing/auto-renew', { enabled: false }, 'new@x.com');
    assert.equal(cs, 200); assert.equal(cancel.autoRenew, false); assert.match(cancel.note, /site owner/);
    const after = (await call('GET', '/api/billing', undefined, 'new@x.com'))[1];
    assert.deepEqual([after.plan.id, after.autoRenew], ['pro', false]);
    assert.ok((await call('GET', '/api/audit', undefined, 'new@x.com'))[1].entries.some(e => e.action === 'Turned plan renewal off'));
  } finally { delete process.env.BILLING_ENABLED; process.env.ALLOWED_EMAILS = 'me@x.com'; server.close(); }
});
