// Engine-down alerts. A process cannot report its own crash, so run this from a different machine or a cron job:
//   */5 * * * * cd /path/to/backend && node --env-file=.env scripts/watchdog.mjs
// It calls ENGINE_URL/api/ready and emails OPS_ALERT_EMAIL once when the engine goes down and once when it is back.
// A hosted uptime monitor (UptimeRobot, Better Stack, Healthchecks.io) pointed at /api/ready does the same job.
import { readFile, writeFile } from 'node:fs/promises';
import { sendMail } from '../alerts.js';
const url = `${(process.env.ENGINE_URL || `http://127.0.0.1:${process.env.PORT || 8000}`).replace(/\/+$/, '')}/api/ready`;
const file = process.env.WATCHDOG_STATE || '.watchdog-state.json';
const prev = JSON.parse(await readFile(file, 'utf8').catch(() => '{"up":true}'));
let up = false, why = '';
try {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const body = await r.json().catch(() => ({}));
  up = r.ok && body.ok === true;
  why = up ? '' : `answered ${r.status}${body.db === false ? ', database not reachable' : ''}${body.cycle?.failing ? ', cycles failing' : ''}${body.cycle?.stale ? ', cycle stuck' : ''}`;
} catch (e) { why = `no answer (${e.name === 'TimeoutError' ? 'timed out' : e.cause?.code ?? e.message})`; }
if (up !== prev.up) {
  const r = await sendMail({ to: process.env.OPS_ALERT_EMAIL, bucket: 'watchdog', perHour: 6,
    subject: `Quorvane engine is ${up ? 'back up' : 'DOWN'}`,
    text: up ? `The engine at ${url} is answering again.` : `The engine at ${url} ${why}.\nOpen trades in Testnet and Live keep their stop orders on the exchange. Paper trades are not managed while the engine is down.` });
  console.log(JSON.stringify({ time: new Date().toISOString(), level: up ? 'info' : 'error', msg: up ? 'engine back up' : 'engine down', why, email: r.sent ? 'sent' : r.reason }));
}
await writeFile(file, JSON.stringify({ up, at: new Date().toISOString(), why }));
process.exitCode = up ? 0 : 1;
