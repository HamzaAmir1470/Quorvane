// Self-hosted mode: serves the API and runs the trading cycle itself, so no external cron is needed.
import app, { runCycle, unlockAll, ensureIndexes, setLoopRunning, runBilling } from './api/index.js';
import { log } from './ops/log.js';
import { cycleResult, opsAlert } from './ops/monitor.js';
for (const key of ['MONGODB_URI', 'ENGINE_TOKEN']) if (!process.env[key]) throw new Error(`${key} is missing from .env`);
if (process.env.ENGINE_TOKEN.length < 32) throw new Error('ENGINE_TOKEN must be at least 32 characters');
const port = +(process.env.PORT || 8000), host = process.env.HOST || '127.0.0.1';
const every = Math.max(15, +(process.env.CYCLE_SECONDS || 60)) * 1000;
const server = app.listen(port, host, () => log.info('engine started', { host, port, cycle_seconds: every / 1000, live_enabled: process.env.LIVE_ENABLED === 'true' }));
let timer, stopping = false;
async function loop() {
  try { const r = await runCycle(); await cycleResult(r.ok !== false, r.message); }
  catch (e) { await cycleResult(false, e.detail ?? e.message); }
  if (!stopping) timer = setTimeout(loop, every);
}
// A lock left by a stopped server would otherwise block actions for a while.
setLoopRunning(true);
// Renewal reminders and plan ends, every hour.
const billingTimer = setInterval(() => runBilling().then(r => r.sent && log.info('renewal emails sent', r)).catch(e => log.error('renewals failed', { error: e })), 36e5);
billingTimer.unref();
Promise.all([unlockAll(), ensureIndexes()]).catch(e => log.error('startup database step failed', { error: e })).finally(loop);

// Stop cleanly on Ctrl+C, systemd stop or a container shutdown: finish the request in flight, then exit.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => {
  if (stopping) return; stopping = true; clearTimeout(timer);
  log.info('engine stopping', { signal: sig });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10000).unref();
});
process.on('unhandledRejection', e => { log.error('unhandled rejection', { error: e }); opsAlert('unexpected error', `Unhandled error: ${e?.message ?? e}`).catch(() => {}); });
process.on('uncaughtException', e => { log.error('uncaught exception, exiting', { error: e }); opsAlert('crashed', `The engine stopped after an uncaught error: ${e?.message}. Your process manager should restart it.`).finally(() => process.exit(1)); });
