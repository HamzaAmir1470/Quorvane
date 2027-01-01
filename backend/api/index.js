import { auth, allowed } from '../auth.js';
import { seal, openKeys } from '../vault.js';
import { billingEnabled, planFor, publicPlan, publicPlans, denied, checkout, verify, parseWebhook, applySubscription, setProviderList } from '../billing.js';
import { enabledProviders, startPayment, handleReturn, handleSafepayWebhook, chargeFor, PROVIDERS, paymentsMode } from '../payments/index.js';
import { runRenewals, message } from '../ops/renewals.js';
import { sendMail } from '../alerts.js';
import { plans as planConfig } from '../billing.js';
setProviderList(enabledProviders);
import { log, requestLog, userRef } from '../ops/log.js';
import { readiness, serverError, opsAlert } from '../ops/monitor.js';
import { audit, drain, diff, AUDIT_KINDS } from '../ops/audit.js';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { prune } from '../retention.js';
import { run, hasKeys, liveEnabled, use, balance } from '../exchange.js';
import { fresh, cycle, fetchMarket, exit, snapshot, saneLevels } from '../engine.js';
import { targets, SWING } from '../quant/trendpro.js';
import { resetBaseline, maxLeverage } from '../risk.js';
import { schema, validate, defaults } from '../settings.js';
import { deliver, alertsConfigured } from '../alerts.js';

let client;
const col = async () => { client ??= new MongoClient(process.env.MONGODB_URI).connect().catch(e => { client = undefined; throw e; }); return (await client).db().collection('state'); };
const db = async () => { await col(); return (await client).db(); };
const auditCol = async () => (await db()).collection('audit');
const paymentsCol = async () => (await db()).collection('payments');
// Indexes: newest-first audit reads per user, and old audit entries removed after AUDIT_RETENTION_DAYS (default 365).
export async function ensureIndexes() {
  const a = await auditCol(), days = Math.max(30, +process.env.AUDIT_RETENTION_DAYS || 365);
  await a.createIndex?.({ user: 1, at: -1 });
  await a.createIndex?.({ at: 1 }, { expireAfterSeconds: days * 86400 });
  const p = await paymentsCol();
  await p.createIndex?.({ user: 1, created: -1 });
  await p.createIndex?.({ tracker: 1 }, { sparse: true });
}
async function writeAudit(events) {
  if (!events.length) return;
  try { await (await auditCol()).insertMany(events); } catch (e) { log.error('audit write failed', { error: e, count: events.length }); }
}
const fail = (status, detail) => Object.assign(new Error(), { status, detail });
// Fill in settings added since the state was saved, and clamp to the current limits.
export const STRATEGIES = ['trend_swing', 'trend_pro', 'confluence', 'pattern'];
// Open positions saved before Jan 2027 could hold a target past zero (a short's 8R backstop on a coin with a wide stop).
// Paper Trend Swing positions also get the new first target at 3R, so they follow the current rules. Testnet and Live
// positions keep their exchange orders, but a target past zero is pulled in on the account.
export function fixTargets(s) {
  for (const p of s.positions ?? []) {
    const dir = p.side === 'LONG' ? 1 : -1, qty = p.qty0 ?? p.qty, dist = qty > 0 ? p.risk / qty : 0;
    if (!(dist > 0) || p.fixed2027) continue;
    const t = p.strategy === 'trend_swing' && !p.demo && !p.banked && !p.tp1 ? targets(p.entry, dir, dist, SWING.tp1R, SWING.tp2R) : null;
    if (t) { p.tp1 = t.tp1; p.tp = t.tp2; p.exits = { ...p.exits, breakeven: true }; }
    const lv = saneLevels(p.side, p.entry, p.entry - dir * dist, p.tp1, p.tp);
    if (lv) { if (p.tp1) p.tp1 = lv.tp1; p.tp = lv.tp2; }
    p.fixed2027 = true;
  }
}
export const upgrade = s => {
  const saved = s.settings?.strategy, c = s.settings = { ...defaults(), ...s.settings };
  if (!s.conf80) { c.min_confidence = 0.8; s.conf80 = true; }
  if (!s.scan100) { c.scan_top_n = 100; s.scan100 = true; }
  // Accounts saved before strategies were selectable keep the engine they were running. New accounts start on Trend Swing.
  if (!STRATEGIES.includes(saved)) c.strategy = c.my_strategy ? 'pattern' : 'confluence';
  delete c.my_strategy;
  c.risk_pct = Math.min(2, Math.max(0.25, c.risk_pct));
  c.leverage = Math.min(20, maxLeverage(), Math.max(1, Math.round(Number(c.leverage) || defaults().leverage)));
  s.mode ??= 'paper'; s.halted ??= ''; s.halts ??= {}; s.scope ??= s.kill ? 'DAILY' : '';
  fixTargets(s);
  return s;
};
const users = async () => { await col(); return (await client).db().collection('users'); };
async function load(id, projection) {
  const c = await col();
  if (!(await c.findOne({ _id: id }, { projection: { _id: 1 } }))) {
    // The first listed email takes over the data saved before accounts existed.
    const old = id === process.env.ALLOWED_EMAILS?.split(',')[0].trim().toLowerCase() && await c.findOne({ _id: 'main' });
    await c.updateOne({ _id: id }, { $setOnInsert: { ...(old || fresh()), _id: id, lock: 0 } }, { upsert: true });
    if (old) await c.deleteOne({ _id: 'main' });
  }
  return upgrade(await c.findOne({ _id: id }, projection && { projection }));
}
// One writer at a time for each user.
async function mutate(id, fn, tries = 40) {
  await load(id);
  const c = await col();
  let s, lock;
  // Wait for a short write to finish instead of refusing straight away.
  for (let i = 0; i < tries && !s; i++) {
    if (i) await new Promise(r => setTimeout(r, 300));
    lock = Date.now() + 90000;
    s = await c.findOneAndUpdate({ _id: id, lock: { $lt: Date.now() } }, { $set: { lock } }, { returnDocument: 'after' });
  }
  if (!s) throw fail(409, 'Another engine operation is in progress. Please retry shortly.');
  try { upgrade(s); use(s.mode); await fn(s); const events = drain(s); await c.replaceOne({ _id: id, lock }, { ...s, lock: 0 }); await writeAudit(events); return s; }
  catch (e) { await c.updateOne({ _id: id, lock }, { $set: { lock: 0 } }); throw e; }
}
let running;
// Only one scan at a time. A request that arrives during a scan shares its result.
export const runCycle = () => running ??= scanAll().finally(() => { running = undefined; });
export const unlockAll = async () => (await col()).updateMany({}, { $set: { lock: 0 } });
async function scanAll() {
  const ids = await (await col()).find({ _id: { $ne: 'main' } }, { projection: { _id: 1 } }).toArray(), failed = [];
  for (const { _id } of ids) {
    try {
      const doc = await (await users()).findOne({ _id }), { plan } = planFor(_id, doc), keys = openKeys(doc);
      await run(keys, async () => {
        const before = await load(_id, { 'signals.candles': 0, 'signals.lines': 0, archive: 0, history: 0 });
        use(before.mode);
        // The plan caps how many pairs are scanned, whatever the saved setting says.
        before.settings.scan_top_n = Math.min(before.settings.scan_top_n ?? plan.features.maxPairs, plan.features.maxPairs);
        const market = before.analysis || before.positions.length ? await fetchMarket(before) : null;
        let mail = [];
        const s = await mutate(_id, async s => {
          // The mode may have been switched while scanning: that result no longer applies.
          if (market && s.mode === before.mode && (s.analysis || s.positions.length)) await cycle(s, market, { signalsPerDay: plan.features.signalsPerDay ?? null });
          prune(s);
          mail = s.outbox ?? []; s.outbox = [];
        }, 1);
        if (mail.length && plan.features.emailAlerts) await deliver(_id, mail, s.mode);
        if (s.last.ok === false) failed.push(`${userRef(_id)}: ${s.last.message}`);
      });
    } catch (e) {
      if (e.status === 409) continue;   // busy: the next scan picks this account up
      log.error('account cycle failed', { user: userRef(_id), error: e });
      failed.push(`${userRef(_id)}: ${e.detail ?? e.message}`);
    }
  }
  return { ok: !failed.length, message: failed.join('; ') || 'ok' };
}
const bearer = name => (req, res, next) => {
  const want = Buffer.from(`Bearer ${process.env[name] ?? ''}`), got = Buffer.from(req.get('authorization') ?? '');
  process.env[name] && got.length === want.length && timingSafeEqual(got, want) ? next() : res.status(401).json({ detail: 'Unauthorized' });
};
const h = fn => (req, res, next) => fn(req, res).then(d => res.json(d)).catch(next);
// Account actions. Alerts queued by the action (a manual close, for example) are emailed after the state is saved.
const view = (s, req) => ({ ...snapshot(s), plan: publicPlan(req.plan), billing_enabled: billingEnabled() });
const act = fn => h(async req => {
  let mail = [];
  const s = await mutate(req.user, async s => { await fn(s, req.body ?? {}, req); mail = s.outbox ?? []; s.outbox = []; });
  if (mail.length && req.plan.features.emailAlerts) deliver(req.user, mail, s.mode).catch(e => log.error('alert email failed', { error: e }));
  return view(s, req);
});

const app = express();
app.disable('x-powered-by');
app.use(requestLog, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, express.json({ limit: '200kb', verify: (req, res, buf) => { req.raw = buf; } }), express.urlencoded({ extended: false, limit: '50kb' }));
// Liveness: the process answers. Readiness: the database answers and the cycle loop is not stuck or failing.
// Both are public and say nothing about accounts, so an uptime monitor can poll them.
let loopRunning = false;
export const setLoopRunning = v => { loopRunning = v; };
app.get('/api/health', (req, res) => res.json({ ok: true, uptime_seconds: Math.round(process.uptime()) }));
app.get('/api/ready', (req, res, next) => readiness(async () => (await db()).command({ ping: 1 }), loopRunning).then(r => res.status(r.ok ? 200 : 503).json(r)).catch(next));
app.all('/api/cycle', bearer('CRON_SECRET'), h(runCycle));
// Billing webhooks. Each needs its own signing secret. The event only changes a plan; it never touches trading.
for (const [source, secret] of [['generic', 'BILLING_WEBHOOK_SECRET'], ['whop', 'WHOP_WEBHOOK_SECRET']]) {
  app.post(`/api/webhooks/${source === 'generic' ? 'billing' : source}`, h(async req => {
    if (!verify(req.headers, req.raw, process.env[secret])) throw fail(401, 'Bad signature.');
    const change = parseWebhook(source, req.body);
    if (!change) return { ok: true, ignored: true };
    const r = await applySubscription(await users(), change);
    await writeAudit([{ user: r.email, kind: 'billing', action: `Plan set to ${r.plan} (${r.status})`, detail: { source, renews: r.renews }, at: new Date() }]);
    log.info('subscription updated', { user: userRef(r.email), plan: r.plan, status: r.status, source });
    return { ok: true };
  }));
}
// Payment returns and webhooks from Safepay, JazzCash and Easypaisa. Public, because the shopper's browser and the
// provider call them. Nothing here grants a plan without a verified signature or a server-to-server status check.
const paid = async order => {
  await writeAudit([{ user: order.user, kind: 'billing', action: `Paid for the ${order.planName} plan with ${order.provider}`, detail: { order: order._id, amount: order.amount, currency: order.currency, mode: order.mode }, at: new Date() }]);
  log.info('payment settled', { user: userRef(order.user), plan: order.plan, provider: order.provider, mode: order.mode });
};
const subscriptionEvent = async (event, user, plan) => {
  const text = { renewed: [`Your Quorvane ${plan.name} plan has renewed`, `Safepay charged your card for another month of ${plan.name}. Thank you.`], 'card-failed': [`Your Quorvane card payment did not go through`, `Safepay could not charge your card for the ${plan.name} plan. Safepay retries failed payments, and your plan keeps working during the grace period. You can also pay with JazzCash or Easypaisa in Settings > Plan.`], 'sub-ended': [`Your Quorvane automatic renewal has stopped`, `Safepay will not charge your card again for the ${plan.name} plan. Your plan keeps the time already paid for. We will email you a renewal link before it ends.`] }[event];
  if (text) await sendMail({ to: user._id, subject: text[0], text: `${text[1]}\n\nQuorvane never asks for card numbers, PINs or one-time codes by email.`, bucket: 'billing', perHour: 5 });
  await writeAudit([{ user: user._id, kind: 'billing', action: { renewed: `The ${plan.name} plan renewed by card`, 'card-failed': `A card renewal for ${plan.name} failed`, 'sub-ended': 'Automatic card renewal stopped' }[event] ?? event, detail: { provider: 'safepay' }, at: new Date() }]);
};
// Renewal reminders, due notices and plan ends. The engine calls it every hour.
export async function runBilling(now = Date.now()) {
  return runRenewals({ users: await users(), now, send: m => sendMail({ ...m, bucket: 'billing', perHour: 5 }), audit: (user, action) => writeAudit([{ user, kind: 'billing', action, detail: {}, at: new Date() }]) });
}
app.all('/api/pay/:provider/return', async (req, res, next) => {
  try {
    const r = await handleReturn(req.params.provider, { ...req.query, ...(typeof req.body === 'object' ? req.body : {}) }, { orders: await paymentsCol(), users: await users(), onPaid: paid });
    if (r.html) return res.type('html').set('Cache-Control', 'no-store').send(r.html);
    res.redirect(303, r.redirect);
  } catch (e) { next(e); }
});
app.post('/api/pay/safepay/webhook', h(async (req, res) => {
  const r = await handleSafepayWebhook(req.headers, req.raw, req.body, { orders: await paymentsCol(), users: await users(), onPaid: paid, onEvent: subscriptionEvent });
  if (r.status !== 200) throw fail(r.status, 'Bad signature.');
  return { ok: true, result: r.result };
}));
app.use(bearer('ENGINE_TOKEN'));
app.get('/api/plans', h(async () => publicPlans()));
app.post('/api/auth/:action', h(async req => {
  const r = await auth(req.params.action, req.body ?? {}, await users());
  if (r.email) await writeAudit([{ user: r.email, kind: 'account', action: req.params.action === 'verify' ? 'Verified email and signed in' : `Signed in${req.params.action === 'google' ? ' with Google' : ''}`, detail: {}, at: new Date() }]);
  return r;
}));
app.use((req, res, next) => {
  const id = (req.get('x-user') ?? '').toLowerCase();
  if (!id.includes('@') || !allowed(id)) return res.status(403).json({ detail: 'Please sign in again.' });
  req.user = id;
  users().then(async u => {
    let doc = await u.findOne({ _id: id });
    // With billing on, a new account starts its free trial of the default plan the first time it opens the app.
    const days = planConfig().billing?.trialDays ?? 0;
    if (billingEnabled() && days > 0 && doc && !doc.trialEnds && !doc.plan) {
      const trialEnds = new Date(Date.now() + days * 864e5).toISOString();
      await u.updateOne({ _id: id }, { $set: { trialEnds } });
      doc = { ...doc, trialEnds };
    }
    const p = planFor(id, doc);
    req.plan = p.plan; req.planSource = p.source; req.account = doc;
    run(openKeys(doc), next);
  }).catch(next);
});
app.get('/api/billing', h(async req => {
  const pub = publicPlans(), a = req.account ?? {};
  return { enabled: billingEnabled(), plan: publicPlan(req.plan), source: req.planSource, status: a.planStatus ?? null, renews: a.planRenews ?? null, trialEnds: a.trialEnds ?? null,
    renewal: a.renewal ?? null, renewProvider: a.renewProvider ?? null, autoRenew: a.autoRenew !== false, graceDays: planConfig().billing?.graceDays ?? 7, trialDays: pub.trialDays, pkrPerUsd: pub.pkrPerUsd, mode: paymentsMode(),
    plans: pub.plans, providers: pub.providers,
    // The amount each provider would charge for each plan, so the user sees it before paying.
    charges: Object.fromEntries(pub.plans.filter(p => p.price > 0).map(p => [p.id, Object.fromEntries(pub.providers.map(x => [x.id, chargeFor(planConfig().plans.find(y => y.id === p.id), x.id)]))])) };
}));
// Turns renewal off (cancel any time) or back on. The plan keeps the time already paid for either way.
app.post('/api/billing/auto-renew', h(async req => {
  const on = req.body?.enabled === true, u = await users(), a = req.account ?? {};
  if (!a.plan) throw fail(400, 'There is no paid plan to renew.');
  let note = '';
  if (!on && a.renewal === 'auto' && a.safepaySub) {
    const r = await PROVIDERS.safepay.cancelSubscription(a.safepaySub, paymentsMode());
    if (r.ok) await u.updateOne({ _id: req.user }, { $set: { renewal: 'manual', safepaySub: null } });
    else {
      note = 'Your renewal is off here. Safepay still needs to stop the card subscription, and the site owner has been asked to do that.';
      await opsAlert('cancel a Safepay subscription', `A user turned renewal off. Cancel subscription ${a.safepaySub} in the Safepay dashboard. Reason it was not cancelled automatically: ${r.reason}.`);
    }
  }
  if (on && a.renewal === 'auto' && !a.safepaySub) note = 'Renewal is on. Your card subscription has ended, so we will email you a payment link before your plan ends.';
  await u.updateOne({ _id: req.user }, { $set: { autoRenew: on } });
  await writeAudit([{ user: req.user, kind: 'billing', action: on ? 'Turned plan renewal on' : 'Turned plan renewal off', detail: {}, at: new Date() }]);
  return { autoRenew: on, note };
}));
app.post('/api/checkout', h(async req => {
  if (!req.body?.provider) return checkout(req.user, req.body?.plan);
  const r = await startPayment(await paymentsCol(), { email: req.user, planId: req.body.plan, provider: String(req.body.provider) });
  await writeAudit([{ user: req.user, kind: 'billing', action: `Started a ${req.body.provider} payment for the ${req.body.plan} plan`, detail: { order: r.orderId }, at: new Date() }]);
  return r;
}));
// The signed-in user's own payments, newest first.
app.get('/api/payments', h(async req => ({ payments: (await (await paymentsCol()).find({ user: req.user }, { sort: { created: -1 }, limit: 20, projection: { _id: 1, plan: 1, planName: 1, provider: 1, amount: 1, currency: 1, status: 1, mode: 1, created: 1, paidAt: 1 } }).toArray())
  .sort((a, b) => new Date(b.created) - new Date(a.created)).slice(0, 20).map(({ user, tracker, ...p }) => p) })));
// The signed-in user's own audit log, newest first. Optional ?kind= filter and ?before= ISO time for paging.
app.get('/api/audit', h(async req => {
  const q = { user: req.user }, kind = String(req.query.kind ?? ''), before = Date.parse(req.query.before ?? '');
  if (kind && AUDIT_KINDS.includes(kind)) q.kind = kind;
  if (before) q.at = { $lt: new Date(before) };
  const limit = Math.min(200, Math.max(1, +req.query.limit || 100));
  const rows = await (await auditCol()).find(q, { sort: { at: -1 }, limit, projection: { _id: 0, user: 0 } }).toArray();
  return { entries: rows.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit).map(({ user, _id, ...e }) => e), kinds: AUDIT_KINDS };
}));
const masked = doc => Object.fromEntries(Object.entries(doc?.keys ?? {}).map(([m, k]) => [m, `saved, ends ${k.key.slice(-4)}`]));
app.get('/api/keys', h(async req => masked(await (await users()).findOne({ _id: req.user }))));
app.put('/api/keys', h(async req => {
  const { mode, key = '', secret = '' } = req.body ?? {}, valid = x => /^[A-Za-z0-9]{20,128}$/.test(x);
  if (!['demo', 'live'].includes(mode) || ((key || secret) && !(valid(key) && valid(secret)))) throw fail(400, 'Check the API key and secret.');
  const s = await load(req.user), u = await users();
  if (s.mode === mode && (s.positions.length || s.auto)) throw fail(400, 'Close positions and turn auto trading off first.');
  await u.updateOne({ _id: req.user }, key ? { $set: { [`keys.${mode}`]: { key, secret: seal(secret) } } } : { $unset: { [`keys.${mode}`]: '' } }, { upsert: true });
  await writeAudit([{ user: req.user, mode: s.mode, kind: 'keys', action: key ? `Saved ${mode === 'demo' ? 'testnet' : 'live'} API key ending ${key.slice(-4)}` : `Removed ${mode === 'demo' ? 'testnet' : 'live'} API key`, detail: {}, at: new Date() }]);
  return masked(await u.findOne({ _id: req.user }));
}));
app.get('/api/state', (req, res, next) => load(req.user, { 'signals.candles': 0, 'signals.lines': 0 }).then(doc => {
  const json = JSON.stringify(view(doc, req));
  res.type('json');
  if (!req.acceptsEncodings('gzip')) return res.send(json);
  res.set('Content-Encoding', 'gzip').send(gzipSync(json));
}).catch(next));
app.get('/api/settings', h(async req => schema((await load(req.user)).settings)));
// The latest research backtest (written by `npm run research`). Read-only and the same for every account.
app.get('/api/backtest', h(async () => {
  const text = await readFile(new URL('../data/backtest-report.json', import.meta.url), 'utf8').catch(() => null);
  if (!text) throw fail(404, 'No backtest has been run on this server yet. Run npm run research in the backend folder.');
  return JSON.parse(text);
}));
app.get('/api/signal/:id/chart', h(async req => {
  const x = (await load(req.user)).signals.find(x => x.id === +req.params.id);
  if (!x?.candles?.length) throw fail(404, 'No chart is stored for this signal.');
  const col_ = k => x.candles.map(c => c[k]);
  return { symbol: x.symbol, timeframe: x.timeframe, title: x.setup, t: col_('t'), o: col_('o'), h: col_('h'), l: col_('l'), c: col_('c'), lines: x.lines ?? [], evidence: x.candles.length - 1, levels: { entry: x.entry, stop: x.stop, tp1: x.tp1, tp2: x.tp2 }, long: x.direction === 'LONG' };
}));
app.put('/api/settings', h(async req => {
  const values = req.body?.values ?? {}, fields = validate(values);
  const cap = values.scan_top_n !== undefined && denied(req.plan, 'maxPairs', +values.scan_top_n);
  if (cap) fields.scan_top_n = cap;
  if (Object.keys(fields).length) throw fail(400, { message: 'Check the highlighted settings.', fields });
  return schema((await mutate(req.user, s => {
    const changes = diff(s.settings, values);
    Object.assign(s.settings, values);
    if (changes.length) audit(s, 'settings', `Changed ${changes.length} setting${changes.length > 1 ? 's' : ''}`, { changes });
  })).settings);
}));
app.post('/api/settings/reset', h(async req => schema((await mutate(req.user, s => {
  const d = defaults(), next = {};
  for (const k of req.body?.keys ?? Object.keys(d)) if (k in d) next[k] = d[k];
  const changes = diff(s.settings, next);
  Object.assign(s.settings, next);
  if (changes.length) audit(s, 'settings', `Reset ${changes.length} setting${changes.length > 1 ? 's' : ''} to defaults`, { changes });
})).settings)));
// Sends one test email to the signed-in address, whatever the alert switches say. Rate limited like every alert.
app.post('/api/alerts/test', h(async req => {
  if (denied(req.plan, 'emailAlerts')) throw fail(402, denied(req.plan, 'emailAlerts'));
  if (!alertsConfigured()) throw fail(400, 'Email alerts are not set up on the server. Set ALERTS_ENABLED=true and the SMTP settings in backend/.env, then restart the engine.');
  const r = await deliver(req.user, [{ kind: 'risk', line: 'This is a test email from Quorvane. Your alerts will look like this.' }], (await load(req.user)).mode);
  if (!r.sent) throw fail(400, `The test email was not sent: ${r.reason}.`);
  return { sent: true, to: req.user };
}));
app.post('/api/analysis', h(async req => {
  const on = req.body?.enabled === true;
  const s = await mutate(req.user, s => { if (s.analysis !== on) audit(s, 'trading', `Turned the market scanner ${on ? 'on' : 'off'}`); if (!on && s.auto) audit(s, 'trading', 'Turned auto trading off'); s.analysis = on; if (!on) s.auto = false; });
  if (on) setImmediate(() => runCycle().catch(e => log.error('cycle failed', { error: e })));   // answer now, scan in the background
  return view(s, req);
}));
app.post('/api/autotrade', act((s, b, req) => {
  if (b.enabled && denied(req.plan, 'autoTrade')) throw fail(402, denied(req.plan, 'autoTrade'));
  if (b.enabled && (!s.analysis || s.kill)) throw fail(400, 'Turn analysis on and clear the kill switch first.');
  if (s.auto !== (b.enabled === true)) audit(s, 'trading', `Turned auto trading ${b.enabled === true ? 'on' : 'off'}`, { risk_pct: s.settings.risk_pct, leverage: s.settings.leverage });
  s.auto = b.enabled === true;
}));
app.post('/api/mode', act(async (s, b, req) => {
  if (!['paper', 'demo', 'live'].includes(b.mode)) throw fail(400, 'Unknown mode.');
  if (denied(req.plan, 'mode', b.mode)) throw fail(402, denied(req.plan, 'mode', b.mode));
  if (b.mode === 'live' && (!liveEnabled() || b.confirm !== 'LIVE')) throw fail(400, 'Live trading needs LIVE_ENABLED=true on the server and the confirmation word.');
  if (b.mode !== 'paper' && !hasKeys(b.mode)) throw fail(400, 'Save your API keys first: Settings, then the API keys card.');
  if (s.positions.length) throw fail(400, 'Close all positions before switching mode.');
  if (s.mode === 'paper') s.paperWallet = s.wallet;
  let wallet = s.paperWallet;
  if (b.mode !== 'paper') { use(b.mode); wallet = await balance().catch(e => { throw fail(400, e.message); }); }
  if (s.mode !== b.mode) audit(s, 'mode', `Switched from ${s.mode} to ${b.mode}`, { balance: wallet });
  s.mode = b.mode; s.auto = false; s.halted = ''; s.halts = {}; s.wallet = wallet; resetBaseline(s, wallet);
}));
app.post('/api/close', act(async (s, b) => { const p = s.positions.find(p => p.symbol === b.symbol); if (!p) throw fail(400, 'No open position.'); await exit(s, p, p.mark, 'manual'); }));
// Deletes records only. Open positions, the balance and the settings stay as they are.
app.post('/api/history/clear', act((s, b) => {
  if (!['trades', 'signals'].includes(b.what)) throw fail(400, 'Choose trades or signals.');
  audit(s, 'account', `Cleared ${b.what === 'trades' ? 'the trade journal' : 'old signals'}`);
  if (b.what === 'trades') s.history = [];
  else { s.signals = s.signals.filter(x => s.positions.some(p => p.id === x.id)); s.archive = []; }
}));
app.post('/api/flatten', act(async s => { audit(s, 'trading', `Closed all positions (${s.positions.length}) and turned auto trading off`); s.auto = false; for (const p of [...s.positions]) await exit(s, p, p.mark, 'flatten'); }));
app.post(['/api/resume', '/api/risk/reset'], act((s, b, req) => { audit(s, 'risk', req.path.endsWith('resume') ? 'Resumed trading' : 'Reset the safety limits', { halted: s.halted || null, kill: s.kill || null }); resetBaseline(s, snapshot(s).account.equity); s.halted = ''; s.halts = {}; }));
app.post('/api/paper-balance', act((s, b) => { if (s.mode !== 'paper') throw fail(400, 'Switch to Paper first.'); if (!(b.amount >= 5 && b.amount <= 1e9) || s.positions.length) throw fail(400, 'Enter at least 5 USDT with no open positions.'); audit(s, 'account', `Set the paper balance to ${b.amount} USDT`, { from: s.wallet }); s.wallet = b.amount; resetBaseline(s, b.amount); }));
app.use((e, req, res, next) => {
  if (e.name === 'MongoServerSelectionError' || e.name === 'MongoNetworkError') {
    log.error('database unavailable', { id: req.id, name: e.name, code: e.cause?.code });
    serverError(e).catch(() => {});
    return res.set('Retry-After', '5').status(503).json({ detail: 'Database temporarily unavailable. Check MongoDB Atlas status, network access, and the server connection string, then retry.' });
  }
  if (!e.status || e.status >= 500) { log.error('server error', { id: req.id, path: req.path, error: e }); serverError(e).catch(() => {}); }
  if (e.type === 'entity.parse.failed') return res.status(400).json({ detail: 'The request body is not valid JSON.' });
  return res.status(e.status || 500).json({ detail: e.detail || 'Server error. Check the logs.' });
});
export default app;
