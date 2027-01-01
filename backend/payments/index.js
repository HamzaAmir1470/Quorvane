// Payments in Pakistan: Safepay, JazzCash and Easypaisa. A provider is on when its credentials are in .env.
// PAYMENTS_MODE=sandbox (the default) uses each provider's test system. Real money needs PAYMENTS_MODE=live.
// Every order is stored in the "payments" collection. A plan is granted only after the provider's answer is verified
// (a signature, or a server-to-server status check), the order and amount match, and the order is still pending.
import { randomInt, createHash } from 'node:crypto';
import * as jazzcash from './jazzcash.js';
import * as easypaisa from './easypaisa.js';
import * as safepay from './safepay.js';
import { plans, planById, periodMs, applySubscription, pkrRate } from '../billing.js';

export const PROVIDERS = { safepay, jazzcash, easypaisa };
export const paymentsMode = () => (process.env.PAYMENTS_MODE === 'live' ? 'live' : 'sandbox');
const publicBase = () => (process.env.ENGINE_PUBLIC_URL ?? '').replace(/\/+$/, '');
const webBase = () => (process.env.WEB_URL ?? '').replace(/\/+$/, '');
// The currency a provider charges in: the plan currency when it supports it, otherwise rupees at PKR_PER_USD.
export const chargeCurrency = p => (p.currencies.includes(plans().currency) ? plans().currency : p.currencies.includes('PKR') && plans().currency === 'USD' && pkrRate() ? 'PKR' : null);
export const enabledProviders = () => (/^https:\/\//.test(publicBase()) ? Object.values(PROVIDERS).filter(p => p.configured() && chargeCurrency(p)) : [])
  .map(p => ({ id: p.id, label: p.label, currency: chargeCurrency(p), autoRenewPlans: p.id === 'safepay' ? plans().plans.filter(x => safepay.subscriptionPlan(x.id)).map(x => x.id) : [] }));
// The amount to charge for a plan with a provider. Rupee amounts are rounded up to a whole rupee.
export function chargeFor(plan, provider) {
  const currency = chargeCurrency(PROVIDERS[provider]);
  return currency === plans().currency ? { amount: plan.price, currency, rate: null } : { amount: Math.ceil(plan.price * pkrRate()), currency, rate: pkrRate() };
}
const fail = (status, detail) => Object.assign(new Error(detail), { status, detail });
export const returnUrl = id => `${publicBase()}/api/pay/${id}/return`;
export const resultUrl = (result, plan = '') => `${webBase()}/settings?tab=plan&payment=${result}${plan ? `&plan=${plan}` : ''}`;
// Up to 20 letters and digits, which every provider accepts as an order reference.
const newOrderId = (now = Date.now()) => `QV${now}${String(randomInt(1e4)).padStart(4, '0')}`;

export async function startPayment(orders, { email, planId, provider }) {
  const p = PROVIDERS[provider], plan = planById(planId);
  if (!p || !enabledProviders().some(x => x.id === provider)) throw fail(400, 'That payment method is not available.');
  if (!plan || plan.default || !(plan.price > 0)) throw fail(400, 'This plan cannot be bought yet.');
  const charge = chargeFor(plan, provider), recurring = provider === 'safepay' && !!safepay.subscriptionPlan(plan.id);
  const order = { _id: newOrderId(), user: email, plan: plan.id, planName: plan.name, provider, ...charge, price: plan.price, priceCurrency: plans().currency, kind: recurring ? 'subscription' : 'one-time', status: 'pending', mode: paymentsMode(), created: new Date() };
  const args = { order, returnUrl: returnUrl(provider), cancelUrl: resultUrl('cancelled', plan.id), mode: order.mode };
  const r = recurring ? await safepay.startSubscription(args) : await p.start(args);
  await orders.insertOne({ ...order, ...(r.tracker && { tracker: r.tracker }) });
  return { orderId: order._id, ...(r.url ? { url: r.url } : { form: r.form }) };
}

// Grants the plan once. Returns 'paid', 'duplicate' or a reason the payment was not accepted.
export async function settle(orders, users, order, check, onPaid = async () => {}) {
  if (!order) return 'unknown order';
  if (!check.ok) { await orders.updateOne({ _id: order._id, status: 'pending' }, { $set: { status: 'failed', reason: String(check.reason ?? '').slice(0, 200), updated: new Date() } }); return check.reason || 'not paid'; }
  if (check.amountMinor != null && check.amountMinor !== Math.round(order.amount * 100)) {
    await orders.updateOne({ _id: order._id, status: 'pending' }, { $set: { status: 'review', reason: `amount ${check.amountMinor} does not match`, updated: new Date() } });
    return 'amount mismatch';
  }
  // Only one caller can move a pending order to paid, so a webhook and a redirect arriving together grant the plan once.
  const won = await orders.findOneAndUpdate({ _id: order._id, status: 'pending' }, { $set: { status: 'paid', ref: String(check.ref ?? '').slice(0, 100), paidAt: new Date() } });
  if (!won) return 'duplicate';
  const doc = await users.findOne({ _id: order.user }), plan = planById(order.plan);
  // Paying again before the plan ends adds a period on top of the time left.
  const from = doc?.plan === order.plan && Date.parse(doc.planRenews ?? '') > Date.now() ? Date.parse(doc.planRenews) : Date.now();
  await applySubscription(users, { email: order.user, plan: order.plan, status: 'active', renews: new Date(from + periodMs(plan)), ref: `${order.provider}:${order._id}` });
  // Subscriptions renew by themselves. One-time payments renew by an emailed link, unless the user turned that off.
  await users.updateOne({ _id: order.user }, { $set: { renewal: order.kind === 'subscription' ? 'auto' : 'manual', renewProvider: order.provider, autoRenew: true, reminders: [] } });
  await onPaid(order);
  return 'paid';
}

// Handles the provider's return to us (browser redirect or post). Returns { redirect } or { html } for the next step.
export async function handleReturn(provider, input, { orders, users, onPaid, fetchImpl = fetch }) {
  const mode = paymentsMode();
  if (provider === 'jazzcash') {
    const v = jazzcash.verify(input);
    if (!v.orderId) return { redirect: resultUrl('failed') };
    const order = await orders.findOne({ _id: v.orderId, provider });
    const r = v.reason === 'bad signature' ? 'bad signature' : await settle(orders, users, order, v, onPaid);
    return { redirect: resultUrl(r === 'paid' || r === 'duplicate' ? 'ok' : 'failed', order?.plan) };
  }
  if (provider === 'easypaisa') {
    if (input.auth_token) return { html: autoPost(easypaisa.confirmForm(String(input.auth_token).slice(0, 200), returnUrl('easypaisa'), mode)) };
    const id = String(input.orderRefNumber ?? input.orderRefNum ?? '');
    const order = id && await orders.findOne({ _id: id, provider });
    if (!order) return { redirect: resultUrl('failed') };
    const r = await settle(orders, users, order, await easypaisa.inquire(order._id, mode, fetchImpl), onPaid);
    return { redirect: resultUrl(r === 'paid' || r === 'duplicate' ? 'ok' : 'failed', order.plan) };
  }
  if (provider === 'safepay') {
    const order = await orders.findOne({ _id: String(input.order ?? ''), provider });
    // The tracker in the redirect must be the one we created for this order. The status comes from Safepay, not the URL.
    if (!order || (input.tracker && input.tracker !== order.tracker)) return { redirect: resultUrl('failed') };
    const r = await settle(orders, users, order, await safepay.inquire(order.tracker, mode, fetchImpl), onPaid);
    return { redirect: resultUrl(r === 'paid' || r === 'duplicate' ? 'ok' : 'failed', order.plan) };
  }
  return { redirect: resultUrl('failed') };
}

// Safepay's signed webhook: one-time payments (payment.succeeded, confirmed with the reporter API) and subscription events.
export async function handleSafepayWebhook(headers, raw, body, { orders, users, onPaid, onEvent = async () => {}, fetchImpl = fetch, now = Date.now() }) {
  if (!safepay.verifyWebhook(headers, raw, body)) return { status: 401, result: 'bad signature' };
  const type = body?.type ?? '', d = body?.data ?? {};
  // A webhook can arrive more than once. Each signed body is handled once.
  const seen = `evt_${createHash('sha256').update(raw ?? JSON.stringify(body)).digest('hex').slice(0, 40)}`;
  if (await orders.findOne({ _id: seen })) return { status: 200, result: 'duplicate' };
  await orders.insertOne({ _id: seen, kind: 'webhook', type, created: new Date(now) });
  if (type === 'payment.succeeded') {
    const tracker = d.tracker?.token ?? d.tracker ?? d.token;
    const order = await orders.findOne(d.metadata?.order_id ? { _id: String(d.metadata.order_id), provider: 'safepay' } : { tracker, provider: 'safepay' });
    if (!order) return { status: 200, result: 'unknown order' };
    return { status: 200, result: await settle(orders, users, order, await safepay.inquire(order.tracker, paymentsMode(), fetchImpl), onPaid) };
  }
  if (!type.startsWith('subscription.')) return { status: 200, result: 'ignored' };
  const order = d.reference ? await orders.findOne({ _id: String(d.reference), provider: 'safepay' }) : null;
  const user = order ? await users.findOne({ _id: order.user }) : d.id ? await users.findOne({ safepaySub: String(d.id) }) : null;
  if (!user) return { status: 200, result: 'unknown subscription' };
  const plan = planById(order?.plan ?? user.plan);
  if (type === 'subscription.created') {
    await users.updateOne({ _id: user._id }, { $set: { safepaySub: String(d.id ?? ''), renewal: 'auto', renewProvider: 'safepay' } });
    return { status: 200, result: 'linked' };
  }
  if (type === 'subscription.payment.succeeded') {
    // The first charge settles the order. Later charges extend the plan by one period from where it ends.
    if (order?.status === 'pending') return { status: 200, result: await settle(orders, users, order, { ok: true, amountMinor: null, ref: d.id }, onPaid) };
    const from = Math.max(now, Date.parse(user.planRenews ?? '') || 0);
    await applySubscription(users, { email: user._id, plan: plan.id, status: 'active', renews: new Date(from + periodMs(plan)), ref: `safepay:${d.id ?? ''}` });
    await users.updateOne({ _id: user._id }, { $set: { renewal: 'auto', reminders: [] } });
    await orders.insertOne({ _id: newOrderId(now), user: user._id, plan: plan.id, planName: plan.name, provider: 'safepay', kind: 'renewal', amount: plan.price, currency: plans().currency, status: 'paid', mode: paymentsMode(), created: new Date(now), paidAt: new Date(now) });
    await onEvent('renewed', user, plan);
    return { status: 200, result: 'renewed' };
  }
  if (type === 'subscription.payment.failed' || type === 'subscription.unpaid') {
    await users.updateOne({ _id: user._id }, { $set: { planStatus: 'past_due' } });
    await onEvent('card-failed', user, plan);
    return { status: 200, result: 'past due' };
  }
  if (['subscription.canceled', 'subscription.ended', 'subscription.paused'].includes(type)) {
    // The plan keeps the time already paid for. Renewal falls back to an emailed link.
    await users.updateOne({ _id: user._id }, { $set: { renewal: 'manual', ...(type !== 'subscription.paused' && { safepaySub: null }) } });
    await onEvent('sub-ended', user, plan);
    return { status: 200, result: type.split('.')[1] };
  }
  return { status: 200, result: 'ignored' };
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// A tiny page that posts a form on load, with a button for browsers that block scripts.
export const autoPost = ({ action, fields }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Continuing to payment</title></head><body style="font-family:system-ui;padding:3rem;text-align:center"><form id="f" method="post" action="${esc(action)}">${Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<p>Taking you to the payment page…</p><button type="submit">Continue</button></form><script>document.getElementById('f').submit()</script></body></html>`;
