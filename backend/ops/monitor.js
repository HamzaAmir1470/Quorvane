// Engine health. The cycle loop and the error handler report here; /api/ready reads it; the owner gets an email
// when the engine keeps failing, when it recovers, and when server errors pile up. OPS_ALERT_EMAIL turns the emails on.
import { log } from './log.js';
import { sendMail } from '../alerts.js';

const state = { started: Date.now(), lastCycle: null, lastOk: null, lastError: '', failures: 0, alerted: false, errors: [], errorAlertAt: 0 };
export const health = () => ({ ...state, errors: state.errors.length });
export const resetMonitor = () => Object.assign(state, { started: Date.now(), lastCycle: null, lastOk: null, lastError: '', failures: 0, alerted: false, errors: [], errorAlertAt: 0 });
const threshold = () => Math.max(1, +process.env.OPS_FAIL_THRESHOLD || 3);
const cycleSeconds = () => Math.max(15, +(process.env.CYCLE_SECONDS || 60));

async function ops(subject, text) {
  const to = process.env.OPS_ALERT_EMAIL;
  if (!to) return { sent: false, reason: 'OPS_ALERT_EMAIL is not set' };
  const r = await sendMail({ to, subject: `Quorvane engine: ${subject}`, text: `${text}\n\nServer time: ${new Date().toISOString()}\nThis email goes to OPS_ALERT_EMAIL. It never contains keys, passwords or user data.`, bucket: 'ops', perHour: 6 });
  if (!r.sent) log.warn('ops email not sent', { reason: r.reason });
  return r;
}

// Called after every engine cycle with its result. A cycle that throws counts as a failure too.
export async function cycleResult(ok, message = '') {
  state.lastCycle = Date.now();
  if (ok) {
    state.lastOk = state.lastCycle;
    if (state.alerted) await ops('recovered', `The engine cycle is working again after ${state.failures} failed cycle(s).`);
    state.failures = 0; state.alerted = false; state.lastError = '';
    return;
  }
  state.failures++; state.lastError = String(message).slice(0, 300);
  log.error('cycle failed', { failures: state.failures, message: state.lastError });
  if (state.failures >= threshold() && !state.alerted) {
    state.alerted = true;
    // Per-account messages can hold user emails, so the alert carries only the count and the first error's text without addresses.
    const clean = state.lastError.replace(/[^\s@;]+@[^\s@:;]+/g, '[user]');
    await ops('cycles failing', `${state.failures} engine cycles in a row have failed. Latest error: ${clean}\nOpen trades keep their exchange stop orders in Testnet and Live. Check the engine logs.`);
  }
}

// Called by the API error handler for every 5xx. More than OPS_ERROR_THRESHOLD (default 20) in an hour sends one email an hour.
export async function serverError(e, now = Date.now()) {
  state.errors = [...state.errors.filter(t => t > now - 36e5), now];
  if (state.errors.length >= Math.max(1, +process.env.OPS_ERROR_THRESHOLD || 20) && now - state.errorAlertAt > 36e5) {
    state.errorAlertAt = now;
    await ops('many server errors', `${state.errors.length} server errors in the last hour. Latest: ${e?.name ?? 'Error'}: ${String(e?.message ?? '').slice(0, 200)}`);
  }
}

// Ready means the database answers and, when this process runs the cycle loop, the last cycle is recent.
export async function readiness(ping, loopRunning) {
  const db = await Promise.race([ping().then(() => true), new Promise(r => setTimeout(() => r(false), 2000))]).catch(() => false);
  const age = state.lastCycle ? Math.round((Date.now() - state.lastCycle) / 1000) : null;
  const stale = loopRunning && Date.now() - state.started > 3 * cycleSeconds() * 1000 && (age === null || age > 3 * cycleSeconds());
  return { ok: db && !stale && !(state.failures >= threshold()), db, cycle: loopRunning ? { age_seconds: age, failing: state.failures >= threshold(), stale } : 'not run by this process' };
}
export const opsAlert = ops;
