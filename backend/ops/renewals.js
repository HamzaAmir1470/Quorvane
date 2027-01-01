// Renewals, run every hour by the engine (and by `npm run renewals`). For each paid plan it sends, once per period:
// a reminder before the renewal date, a notice on the date, reminders during the grace period, and an end notice.
// Safepay subscriptions are charged by Safepay; JazzCash and Easypaisa have no automatic charge here, so their
// renewal is a link in these emails. Nothing in this file charges money.
import { plans, planById, billingEnabled, pkrRate } from '../billing.js';
const DAY = 864e5;
const fmtDate = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: process.env.DAY_TIMEZONE || 'Asia/Karachi' });
const money = p => `${plans().currency === 'USD' ? '$' : `${plans().currency} `}${p.price}`;
const rupees = p => (plans().currency === 'USD' && pkrRate() ? ` (about Rs ${Math.ceil(p.price * pkrRate()).toLocaleString('en-US')} with JazzCash or Easypaisa)` : '');
const link = p => `${(process.env.WEB_URL ?? '').replace(/\/+$/, '')}/settings?tab=plan&plan=${p.id}`;
const footer = '\n\nYou get this email because you have a Quorvane plan. Quorvane never asks for card numbers, PINs or one-time codes by email.';

// The emails, by event. Each returns { subject, text } or null when nothing should be sent.
export function message(event, doc, plan, { grace, now }) {
  const renews = Date.parse(doc.planRenews), auto = doc.renewal === 'auto' && doc.autoRenew !== false, on = doc.autoRenew !== false;
  const stops = fmtDate(renews + grace);
  if (event === 'soon') {
    if (!on) return { subject: `Your Quorvane ${plan.name} plan ends on ${fmtDate(renews)}`, text: `Your ${plan.name} plan ends on ${fmtDate(renews)}, because you turned renewal off. You can turn it back on, or pay for another month, here: ${link(plan)}${footer}` };
    if (auto) return { subject: `Your Quorvane ${plan.name} plan renews on ${fmtDate(renews)}`, text: `Safepay will charge your saved card ${money(plan)} for another month of ${plan.name} on ${fmtDate(renews)}. To stop it, turn renewal off in Settings > Plan before then: ${link(plan)}${footer}` };
    return { subject: `Renew your Quorvane ${plan.name} plan by ${fmtDate(renews)}`, text: `Your ${plan.name} plan is paid until ${fmtDate(renews)}. To keep it, pay ${money(plan)}${rupees(plan)} for the next month here: ${link(plan)}\nJazzCash and Easypaisa payments are not charged automatically, so this link is how your plan renews.${footer}` };
  }
  if (event === 'due') {
    if (!on) return null;
    if (auto) return { subject: `Your Quorvane card payment has not come through yet`, text: `Safepay has not confirmed the ${money(plan)} renewal of your ${plan.name} plan. Safepay retries failed card payments. Your plan keeps working until ${stops}. You can also pay with JazzCash or Easypaisa here: ${link(plan)}${footer}` };
    return { subject: `Your Quorvane ${plan.name} plan is due today`, text: `Your ${plan.name} plan was paid until today. It keeps working until ${stops} while you renew. Pay ${money(plan)}${rupees(plan)} here: ${link(plan)}${footer}` };
  }
  if (event === 'grace') {
    if (!on) return null;
    const left = Math.max(1, Math.ceil((renews + grace - now) / DAY));
    return { subject: `Your Quorvane ${plan.name} plan stops in ${left} day${left > 1 ? 's' : ''}`, text: `We have not received the payment for your ${plan.name} plan. It stops on ${stops}, and then the engine makes no new signals for your account. Your settings and history are kept. Pay ${money(plan)}${rupees(plan)} here: ${link(plan)}${footer}` };
  }
  if (event === 'ended') return { subject: `Your Quorvane ${plan.name} plan has ended`, text: `Your ${plan.name} plan has ended${on ? ' because no payment came in' : ''}. Open trades are still managed, but there are no new signals. Your settings, trades and activity log are kept. Choose a plan to start again: ${link(plan)}${footer}` };
  return null;
}

// What should happen for one account now: the event name and the status to store, or null.
export function due(doc, now, { grace, remindDays }) {
  const renews = Date.parse(doc.planRenews ?? '');
  if (!doc.plan || !Number.isFinite(renews) || !['active', 'past_due', 'trialing'].includes(doc.planStatus)) return null;
  const sent = new Set(doc.reminders ?? []), key = e => `${doc.planRenews.slice(0, 10)}:${e}`, on = doc.autoRenew !== false;
  const pick = (event, status) => (sent.has(key(event)) ? null : { event, status, key: key(event) });
  if (now >= renews + grace || (!on && now >= renews)) return pick('ended', on ? 'lapsed' : 'canceled') ?? null;
  if (now >= renews + grace - 2 * DAY) return pick('grace', 'past_due');
  if (now >= renews) return pick('due', doc.renewal === 'auto' && now < renews + DAY ? doc.planStatus : 'past_due');
  if (now >= renews - remindDays * DAY) return pick('soon', doc.planStatus);
  return null;
}

export async function runRenewals({ users, send, audit = async () => {}, now = Date.now() }) {
  if (!billingEnabled()) return { checked: 0, sent: 0 };
  const b = plans().billing ?? {}, opts = { grace: (b.graceDays ?? 7) * DAY, remindDays: b.reminderDays ?? 3 };
  const docs = await users.find({}, { projection: { _id: 1, plan: 1, planStatus: 1, planRenews: 1, renewal: 1, autoRenew: 1, reminders: 1 } }).toArray();
  let sent = 0, checked = 0;
  for (const doc of docs) {
    const plan = planById(doc.plan); if (!plan) continue;
    const step = due(doc, now, opts); checked++;
    if (!step) continue;
    // Record the step before sending, so a crash between the two never sends the same email twice.
    await users.updateOne({ _id: doc._id }, { $set: { planStatus: step.status, reminders: [...(doc.reminders ?? []).slice(-20), step.key] } });
    const m = message(step.event, doc, plan, { ...opts, now });
    if (m && (await send({ to: doc._id, ...m })).sent) sent++;
    if (step.event === 'ended') await audit(doc._id, `The ${plan.name} plan ended (${step.status === 'canceled' ? 'renewal was off' : 'no payment'})`);
  }
  return { checked, sent };
}
