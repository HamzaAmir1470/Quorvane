// Safepay hosted checkout. We create a payment session server to server, send the shopper to Safepay, and confirm the
// result with Safepay's reporter API (and the signed payment.succeeded webhook) before granting anything.
// Built from Safepay's public developer docs. Check the checkout link format in your sandbox dashboard before going live.
import { createHmac, timingSafeEqual } from 'node:crypto';
const HOSTS = { sandbox: 'https://sandbox.api.getsafepay.com', live: 'https://api.getsafepay.com' };
const host = mode => process.env.SAFEPAY_HOST || HOSTS[mode];
const env = () => ({ key: process.env.SAFEPAY_API_KEY, secret: process.env.SAFEPAY_SECRET_KEY, webhook: process.env.SAFEPAY_WEBHOOK_SECRET });
export const id = 'safepay', label = 'Safepay', currencies = ['PKR', 'USD'];
export const configured = () => { const e = env(); return !!(e.key && e.secret); };

async function call(mode, path, { method = 'GET', body } = {}, fetchImpl = fetch) {
  const r = await fetchImpl(`${host(mode)}${path}`, { method, signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json', 'X-SFPY-MERCHANT-SECRET': env().secret }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d?.status?.message ?? `Safepay answered ${r.status}`), { status: 502, detail: 'Could not start the Safepay checkout. Try again later.' });
  return d;
}

export async function start({ order, returnUrl, cancelUrl, mode }, fetchImpl = fetch) {
  const session = await call(mode, '/order/payments/v3/', { method: 'POST', body: { merchant_api_key: env().key, intent: 'CYBERSOURCE', mode: 'payment', currency: order.currency, amount: Math.round(order.amount * 100), metadata: { source: 'quorvane', order_id: order._id } } }, fetchImpl);
  const tracker = session?.data?.tracker?.token;
  const tbt = (await call(mode, '/client/passport/v1/token', { method: 'POST' }, fetchImpl))?.data;
  if (!tracker || !tbt) throw Object.assign(new Error('Safepay session incomplete'), { status: 502, detail: 'Could not start the Safepay checkout. Try again later.' });
  const q = new URLSearchParams({ environment: mode === 'live' ? 'production' : 'sandbox', tracker, tbt, source: 'hosted', redirect_url: `${returnUrl}?order=${order._id}`, cancel_url: cancelUrl });
  return { url: `${process.env.SAFEPAY_CHECKOUT_URL || `${host(mode)}/embedded/`}?${q}`, tracker };
}

// Confirms a tracker with the reporter API: it must have ended and be for the amount we asked.
export async function inquire(tracker, mode, fetchImpl = fetch) {
  if (!/^track_[\w-]{8,64}$/.test(tracker ?? '')) return { ok: false, reason: 'no tracker' };
  const d = await call(mode, `/reporter/api/v1/payments/${tracker}`, {}, fetchImpl).catch(e => ({ error: e.message }));
  const t = d?.data?.tracker ?? d?.data;
  if (!t) return { ok: false, reason: d.error ?? 'unknown tracker' };
  const minor = t.purchase_totals?.quote_amount?.amount ?? t.amount;
  return { ok: t.state === 'TRACKER_ENDED', amountMinor: minor == null ? null : Math.round(+minor), ref: tracker, reason: t.state ?? '' };
}

// Webhook signature: HMAC-SHA512 hex of the request body, keyed with the endpoint's shared secret, in X-SFPY-SIGNATURE.
// Safepay's docs hash the JSON payload, so both the raw bytes and the re-serialised JSON are accepted.
export function verifyWebhook(headers, raw, body) {
  const secret = env().webhook, got = String(headers['x-sfpy-signature'] ?? '');
  if (!secret || !got) return false;
  return [raw, Buffer.from(JSON.stringify(body ?? {}))].filter(Boolean).some(data => {
    const want = createHmac('sha512', secret).update(data).digest('hex');
    return want.length === got.length && timingSafeEqual(Buffer.from(want), Buffer.from(got));
  });
}

// Safepay Subscriptions: a plan created in the Safepay dashboard, charged by Safepay on a schedule. Set its id per plan
// in .env as SAFEPAY_PLAN_<PLAN ID>, for example SAFEPAY_PLAN_PRO=plan_123. The signed webhooks are the source of truth.
const CHECKOUT = { sandbox: 'https://sandbox.api.getsafepay.com', live: 'https://getsafepay.com' };
export const subscriptionPlan = planId => process.env[`SAFEPAY_PLAN_${String(planId).toUpperCase()}`] || '';
export async function startSubscription({ order, returnUrl, cancelUrl, mode }, fetchImpl = fetch) {
  const token = (await call(mode, '/client/passport/v1/token', { method: 'POST' }, fetchImpl))?.data;
  if (!token) throw Object.assign(new Error('no Safepay auth token'), { status: 502, detail: 'Could not start the Safepay checkout. Try again later.' });
  const q = new URLSearchParams({ plan_id: subscriptionPlan(order.plan), auth_token: token, env: mode === 'live' ? 'production' : 'sandbox', redirect_url: `${returnUrl}?order=${order._id}`, cancel_url: cancelUrl, reference: order._id });
  return { url: `${process.env.SAFEPAY_SUBSCRIBE_URL || `${CHECKOUT[mode]}/checkout/auth/login`}?${q}` };
}
// Stops Safepay from charging again. Safepay's guide names the call but not its path, so it is read from
// SAFEPAY_SUBSCRIPTION_CANCEL_PATH (for example /subscriptions/v1/{id}/cancel, taken from Safepay's API reference).
export async function cancelSubscription(subId, mode, fetchImpl = fetch) {
  const path = process.env.SAFEPAY_SUBSCRIPTION_CANCEL_PATH;
  if (!path) return { ok: false, reason: 'SAFEPAY_SUBSCRIPTION_CANCEL_PATH is not set' };
  try { await call(mode, path.replace('{id}', encodeURIComponent(subId)), { method: 'POST' }, fetchImpl); return { ok: true }; }
  catch (e) { return { ok: false, reason: e.message }; }
}
