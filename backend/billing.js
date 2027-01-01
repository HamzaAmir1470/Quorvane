// Plans and subscriptions. Plans come from plans.json. Billing is off unless BILLING_ENABLED=true (PAYWALL=true also
// works, for older setups). With billing off, every account gets the top plan, which suits a private self-hosted engine.
// Any payment provider can grant a plan: a signed webhook, the Whop adapter, or `npm run set-plan` for manual billing.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

let config;
export function loadPlans(text) {
  const c = JSON.parse(text ?? readFileSync(new URL('./plans.json', import.meta.url), 'utf8'));
  const ids = new Set();
  if (!Array.isArray(c.plans) || !c.plans.length) throw new Error('plans.json needs at least one plan');
  for (const p of c.plans) {
    if (!/^[a-z0-9_-]{2,30}$/.test(p.id ?? '') || ids.has(p.id)) throw new Error(`plans.json: bad or repeated plan id "${p.id}"`);
    ids.add(p.id);
    if (p.price !== null && !(Number.isFinite(p.price) && p.price >= 0)) throw new Error(`plans.json: price of ${p.id} must be null or a number`);
    if (!p.features?.modes?.includes('paper')) throw new Error(`plans.json: every plan must include paper mode (${p.id})`);
    const n = p.features.signalsPerDay;
    if (n !== null && n !== undefined && !(Number.isInteger(n) && n > 0)) throw new Error(`plans.json: signalsPerDay of ${p.id} must be null or a whole number above 0`);
  }
  if (c.plans.filter(p => p.default).length !== 1) throw new Error('plans.json: exactly one plan needs "default": true');
  return (config = c);
}
export const plans = () => config ?? loadPlans();
const byId = id => plans().plans.find(p => p.id === id);
export const defaultPlan = () => plans().plans.find(p => p.default);
export const topPlan = () => plans().plans.at(-1);
// What an account gets with no paid plan, no trial and no fallbackPlan: it can sign in, see its data and pay, but the
// engine makes no new signals and does not trade automatically. Open positions are still managed.
export const NO_PLAN = { id: 'none', name: 'No plan', price: null, interval: 'month', tagline: 'Choose a plan to get signals.', features: { modes: ['paper'], autoTrade: false, maxPairs: 20, signalsPerDay: 0, emailAlerts: false }, highlights: [], checkout: {} };
export const billingEnabled = () => process.env.BILLING_ENABLED === 'true' || process.env.PAYWALL === 'true';
const owner = email => email && email === process.env.ALLOWED_EMAILS?.split(',')[0].trim().toLowerCase();

// The plan an account has right now, and why.
export function planFor(email, doc, now = Date.now()) {
  if (!billingEnabled()) return { plan: topPlan(), source: 'billing off' };
  if (owner(email)) return { plan: topPlan(), source: 'owner' };
  const b = plans().billing ?? {}, grace = (b.graceDays ?? 7) * 864e5;
  // A paid plan stays on through its paid period and the grace period after it, also while a renewal is overdue.
  if (doc?.plan && byId(doc.plan) && ['active', 'trialing', 'past_due'].includes(doc.planStatus) && !(doc.planRenews && Date.parse(doc.planRenews) + grace < now)) {
    return { plan: byId(doc.plan), source: doc.planStatus === 'past_due' || (doc.planRenews && Date.parse(doc.planRenews) < now) ? 'grace' : 'subscription' };
  }
  if (doc?.trialEnds && Date.parse(doc.trialEnds) > now) return { plan: defaultPlan(), source: 'trial' };
  if (doc?.paid && byId(b.legacyPaidPlan)) return { plan: byId(b.legacyPaidPlan), source: 'one-time unlock' };
  if (b.fallbackPlan && byId(b.fallbackPlan)) return { plan: byId(b.fallbackPlan), source: 'default' };
  return { plan: NO_PLAN, source: doc?.plan ? 'lapsed' : 'none' };
}
const MODE = { paper: 'Paper trading', demo: 'Testnet trading', live: 'Live trading' };
// What the browser may see about a plan.
// Payment providers whose credentials are set. Imported lazily to keep billing.js free of provider code.
let providerList = () => [];
export const setProviderList = f => { providerList = f; };
export const publicPlan = p => ({ id: p.id, name: p.name, price: p.price, currency: plans().currency, interval: p.interval, tagline: p.tagline ?? '', default: !!p.default, features: p.features,
  highlights: p.id === 'none' ? [] : [...(p.highlights ?? []), ...p.features.modes.map(m => MODE[m]), p.features.signalsPerDay ? `${p.features.signalsPerDay} signals a day` : 'No daily signal limit', p.features.autoTrade ? 'Auto trading' : 'Signals only, no auto trading', `Scans up to ${p.features.maxPairs} pairs`, ...(p.features.emailAlerts ? ['Email alerts'] : [])],
  purchasable: p.price !== null && p.price > 0 && !!(p.checkout?.url || (plans().billing?.provider === 'whop' && p.checkout?.providerPlanId) || providerList().length) });
export const publicPlans = () => ({ currency: plans().currency, billing: billingEnabled(), trialDays: plans().billing?.trialDays ?? 0, pkrPerUsd: pkrRate(), providers: providerList(), plans: plans().plans.map(publicPlan) });
// Rupees per US dollar for JazzCash and Easypaisa, from PKR_PER_USD. null when unset, which keeps those providers off.
export const pkrRate = () => { const r = +process.env.PKR_PER_USD; return r >= 50 && r <= 2000 ? r : null; };
export const planById = byId;
export const periodMs = p => periodDays(p) * 864e5;

// A short reason for a refused action, or '' when the plan allows it.
export function denied(plan, what, value) {
  const f = plan.features, need = { mode: MODE[value] ?? value, autoTrade: 'Auto trading', emailAlerts: 'Email alerts', maxPairs: `Scanning ${value} pairs` }[what];
  if (plan.id === 'none' && need && !(what === 'mode' && value === 'paper') && !(what === 'maxPairs' && value <= f.maxPairs)) return `${need} needs a plan. Choose one in Settings > Plan.`;
  if (what === 'mode' && !f.modes.includes(value)) return `${MODE[value] ?? value} is not part of your ${plan.name} plan. See Settings > Plan.`;
  if (what === 'autoTrade' && !f.autoTrade) return `Auto trading is not part of your ${plan.name} plan. See Settings > Plan.`;
  if (what === 'emailAlerts' && !f.emailAlerts) return `Email alerts are not part of your ${plan.name} plan. See Settings > Plan.`;
  if (what === 'maxPairs' && value > f.maxPairs) return `Your ${plan.name} plan scans up to ${f.maxPairs} pairs.`;
  return '';
}

// Stores a subscription on the user document. Unknown plans and statuses are refused.
export async function applySubscription(users, { email, plan, status = 'active', renews = null, ref = '' }) {
  email = String(email ?? '').trim().toLowerCase();
  if (!email.includes('@') || !byId(plan)) throw Object.assign(new Error(), { status: 400, detail: 'Unknown user or plan.' });
  if (!['active', 'trialing', 'past_due', 'canceled', 'lapsed'].includes(status)) throw Object.assign(new Error(), { status: 400, detail: 'Unknown subscription status.' });
  await users.updateOne({ _id: email }, { $set: { plan, planStatus: status, planRenews: renews ? new Date(renews).toISOString() : null, planRef: String(ref).slice(0, 100), planUpdated: new Date().toISOString() } }, { upsert: true });
  return { email, plan, status, renews };
}
const periodDays = p => ({ week: 7, month: 31, year: 366 })[p?.interval] ?? 31;

export async function checkout(email, planId) {
  const p = byId(planId);
  if (!p || p.default && p.price === null) throw Object.assign(new Error(), { status: 400, detail: 'Choose a paid plan.' });
  const pub = publicPlan(p);
  if (!pub.purchasable || !(p.checkout?.url || plans().billing?.provider === 'whop')) throw Object.assign(new Error(), { status: 400, detail: `Checkout for ${p.name} is not set up yet.` });
  if (p.checkout.url) return { url: p.checkout.url };
  const r = await fetch(`${process.env.WHOP_API || 'https://api.whop.com/api/v1'}/checkout_configurations`, {
    method: 'POST', signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${process.env.WHOP_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ variant_id: p.checkout.providerPlanId, metadata: { app: 'quorvane', user: email, plan: p.id }, redirect_url: process.env.WEB_URL }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.purchase_url) throw Object.assign(new Error(), { status: 502, detail: 'Could not start checkout. Try again later.' });
  return { url: d.purchase_url };
}

// Standard Webhooks signature: HMAC-SHA256 of "id.timestamp.body", base64. Used by Whop and many other providers.
export function verify(headers, raw, secret, now = Date.now()) {
  const id = headers['webhook-id'], ts = headers['webhook-timestamp'];
  if (!secret || !id || !raw || !(Math.abs(now / 1000 - ts) < 300)) return false;
  const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : secret;
  const want = Buffer.from(createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest('base64'));
  return String(headers['webhook-signature'] ?? '').split(' ').some(s => { const got = Buffer.from(s.split(',')[1] ?? ''); return got.length === want.length && timingSafeEqual(got, want); });
}

// Turns a webhook into a subscription change, or null when the event does not concern Quorvane.
// Generic format (any provider, or a small adapter you write): { type: "subscription.updated", data: { email, plan, status, current_period_end, id } }.
// Whop: a payment.succeeded with metadata { app: "quorvane", user, plan } extends access by one billing period.
export function parseWebhook(source, body, now = Date.now()) {
  const d = body?.data ?? {};
  if (source === 'generic' && /^subscription\./.test(body?.type ?? '')) {
    return { email: d.email, plan: d.plan, status: body.type === 'subscription.canceled' ? 'canceled' : d.status ?? 'active', renews: d.current_period_end ?? null, ref: d.id ?? '' };
  }
  if (source === 'whop' && body?.type === 'payment.succeeded' && d.metadata?.app === 'quorvane' && d.metadata.user) {
    const plan = byId(d.metadata.plan) ? d.metadata.plan : plans().billing?.legacyPaidPlan;
    return { email: d.metadata.user, plan, status: 'active', renews: new Date(now + periodDays(byId(plan)) * 864e5).toISOString(), ref: d.id ?? '' };
  }
  return null;
}
