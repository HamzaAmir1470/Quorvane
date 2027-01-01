import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { verify, planFor, loadPlans, publicPlans, denied, parseWebhook, applySubscription, checkout } from '../billing.js';

const sign = (secret, id, ts, body) => createHmac('sha256', secret).update(`${id}.${ts}.${body}`).digest('base64');

test('only a correctly signed, recent webhook passes', () => {
  const ts = Math.floor(Date.now() / 1000), h = { 'webhook-id': 'm1', 'webhook-timestamp': String(ts), 'webhook-signature': `v1,${sign('ws_secret', 'm1', ts, '{}')}` };
  assert.ok(verify(h, '{}', 'ws_secret'));
  assert.ok(!verify(h, '{"x":1}', 'ws_secret'));
  assert.ok(!verify(h, '{}', 'ws_secret', Date.now() + 6e5));
  assert.ok(!verify(h, '{}', undefined), 'no secret set means every webhook is refused');
  const key = Buffer.from('raw-key-bytes').toString('base64'), h2 = { ...h, 'webhook-signature': `v1,${createHmac('sha256', Buffer.from(key, 'base64')).update(`m1.${ts}.{}`).digest('base64')}` };
  assert.ok(verify(h2, '{}', `whsec_${key}`), 'Standard Webhooks whsec_ secrets are decoded');
});

test('the shipped plans.json has the prices you set, monthly in US dollars', () => {
  const c = loadPlans(readFileSync(new URL('../plans.json', import.meta.url), 'utf8'));
  assert.equal(c.currency, 'USD');
  assert.deepEqual(c.plans.map(p => [p.id, p.price, p.interval]), [['basic', 5, 'month'], ['pro', 17, 'month'], ['elite', 25, 'month']]);
  assert.deepEqual(c.plans.map(p => p.features.signalsPerDay), [5, 25, null]);
  assert.ok(publicPlans().plans.every(p => !p.purchasable), 'nothing can be bought until a payment provider is set up');
  assert.throws(() => loadPlans(JSON.stringify({ plans: [{ id: 'aa', price: null, features: { modes: ['demo'] }, default: true }] })), /paper/);
  assert.throws(() => loadPlans(JSON.stringify({ plans: [{ id: 'aa', price: -5, features: { modes: ['paper'] }, default: true }] })), /price/);
  loadPlans();
});

test('plans decide what an account may do, with a trial and a grace period', () => {
  process.env.ALLOWED_EMAILS = 'me@x.com,*';
  delete process.env.BILLING_ENABLED; delete process.env.PAYWALL;
  assert.equal(planFor('a@b.com', {}).plan.id, 'elite', 'billing off: everyone gets the top plan');
  process.env.BILLING_ENABLED = 'true';
  const now = Date.parse('2027-01-10T00:00:00Z');
  assert.equal(planFor('a@b.com', {}, now).plan.id, 'none', 'Basic costs money now, so an unpaid account has no plan');
  assert.deepEqual(planFor('a@b.com', { trialEnds: '2027-01-12T00:00:00Z' }, now), { plan: planFor('a@b.com', { trialEnds: '2027-01-12T00:00:00Z' }, now).plan, source: 'trial' });
  assert.equal(planFor('a@b.com', { trialEnds: '2027-01-12T00:00:00Z' }, now).plan.id, 'basic');
  assert.equal(planFor('a@b.com', { trialEnds: '2027-01-09T00:00:00Z' }, now).plan.id, 'none', 'trial over');
  assert.equal(planFor('me@x.com', {}).source, 'owner');
  assert.equal(planFor('a@b.com', { paid: true }, now).plan.id, 'pro', 'the old one-time unlock maps to a plan');
  assert.equal(planFor('a@b.com', { plan: 'pro', planStatus: 'active', planRenews: '2027-01-20T00:00:00Z' }, now).source, 'subscription');
  assert.deepEqual([planFor('a@b.com', { plan: 'pro', planStatus: 'past_due', planRenews: '2027-01-05T00:00:00Z' }, now).plan.id, planFor('a@b.com', { plan: 'pro', planStatus: 'past_due', planRenews: '2027-01-05T00:00:00Z' }, now).source], ['pro', 'grace'], '5 days late is inside the 7-day grace');
  assert.equal(planFor('a@b.com', { plan: 'pro', planStatus: 'past_due', planRenews: '2027-01-02T00:00:00Z' }, now).plan.id, 'none', 'after the grace period the plan stops');
  assert.equal(planFor('a@b.com', { plan: 'pro', planStatus: 'canceled', planRenews: '2027-01-20T00:00:00Z' }, now).plan.id, 'none');
  const none = planFor('a@b.com', {}, now).plan, basic = planFor('a@b.com', { trialEnds: '2027-01-12T00:00:00Z' }, now).plan;
  assert.match(denied(none, 'mode', 'demo'), /Testnet trading needs a plan/);
  assert.match(denied(none, 'autoTrade'), /Auto trading needs a plan/);
  assert.equal(denied(none, 'mode', 'paper'), '');
  assert.match(denied(basic, 'mode', 'demo'), /Testnet trading is not part of your Basic plan/);
  assert.match(denied(basic, 'emailAlerts'), /Email alerts/);
  assert.match(denied(basic, 'maxPairs', 50), /up to 20 pairs/);
  delete process.env.BILLING_ENABLED;
});

test('webhooks from any provider become a subscription change', async () => {
  const g = parseWebhook('generic', { type: 'subscription.updated', data: { email: 'A@B.com', plan: 'pro', status: 'active', current_period_end: '2027-02-01T00:00:00Z', id: 'sub_1' } });
  assert.deepEqual(g, { email: 'A@B.com', plan: 'pro', status: 'active', renews: '2027-02-01T00:00:00Z', ref: 'sub_1' });
  assert.equal(parseWebhook('generic', { type: 'subscription.canceled', data: { email: 'a@b.com', plan: 'pro' } }).status, 'canceled');
  assert.equal(parseWebhook('generic', { type: 'invoice.created', data: {} }), null);
  const w = parseWebhook('whop', { type: 'payment.succeeded', data: { id: 'p1', metadata: { app: 'quorvane', user: 'a@b.com', plan: 'elite' } } }, Date.parse('2027-01-01T00:00:00Z'));
  assert.equal(w.plan, 'elite'); assert.equal(w.renews, '2027-02-01T00:00:00.000Z');
  assert.equal(parseWebhook('whop', { type: 'payment.succeeded', data: { metadata: { app: 'other' } } }), null);
  const rows = {};
  const users = { updateOne: async (q, u) => { rows[q._id] = { ...rows[q._id], ...u.$set }; } };
  await applySubscription(users, g);
  assert.equal(rows['a@b.com'].plan, 'pro');
  await assert.rejects(applySubscription(users, { ...g, plan: 'platinum' }), e => e.status === 400);
  await assert.rejects(applySubscription(users, { ...g, status: 'free-forever' }), e => e.status === 400);
  await assert.rejects(checkout('a@b.com', 'pro'), e => /not set up yet/.test(e.detail));
  loadPlans();
});

import { fresh, takeQuota, snapshot } from '../engine.js';
test('the Basic plan allows 5 signals a day, then resets the next day', () => {
  const s = fresh(), day1 = Date.parse('2027-01-10T08:00:00Z'), day2 = Date.parse('2027-01-11T08:00:00Z');
  const got = Array.from({ length: 8 }, () => takeQuota(s, 5, day1));
  assert.deepEqual(got, [true, true, true, true, true, false, false, false]);
  assert.equal(s.events.filter(e => /Daily signal limit/.test(e.msg)).length, 1, 'logged once, not every cycle');
  assert.equal(takeQuota(s, 5, day2), true);
  assert.equal(s.quota.used, 1);
  assert.ok(Array.from({ length: 50 }, () => takeQuota(s, null, day2)).every(Boolean), 'no limit on Elite');
  const locked = fresh();
  assert.equal(takeQuota(locked, 0, day1), false, 'no plan means no new signals');
  assert.equal(typeof snapshot(s).signals_used_today, 'number');
});
