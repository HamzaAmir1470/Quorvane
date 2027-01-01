// Structured logs: one JSON object per line on stdout or stderr, so any log service can parse and search them.
// LOG_FORMAT=pretty prints readable lines for local use. LOG_LEVEL=debug|info|warn|error (default info).
// Values under keys that look secret are replaced, and long strings are cut, so a log line never carries a key or password.
import { createHash } from 'node:crypto';
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const SECRET = /pass|secret|token|authorization|cookie|api[_-]?key|^key$|signature|code$/i;
let sink = null;   // tests capture lines here
export const captureLogs = f => { sink = f; };

export function redact(v, depth = 0) {
  if (v instanceof Error) return { name: v.name, message: v.message, ...(v.status && { status: v.status }), ...(process.env.LOG_STACKS === 'true' && { stack: v.stack }) };
  if (typeof v === 'string') return v.length > 500 ? `${v.slice(0, 500)}…` : v;
  if (!v || typeof v !== 'object' || depth > 4) return v;
  if (Array.isArray(v)) return v.slice(0, 20).map(x => redact(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) ? '[redacted]' : redact(x, depth + 1)]));
}
// A short stable id for an email address, so logs can follow one user without storing the address.
export const userRef = email => email ? createHash('sha256').update(String(email).toLowerCase()).digest('hex').slice(0, 10) : undefined;

function write(level, msg, fields = {}) {
  if (LEVELS[level] < (LEVELS[process.env.LOG_LEVEL] ?? 20)) return;
  const entry = { time: new Date().toISOString(), level, msg, ...redact(fields) };
  if (sink) return sink(entry);
  const line = process.env.LOG_FORMAT === 'pretty'
    ? `${entry.time} ${level.toUpperCase().padEnd(5)} ${msg}${Object.keys(fields).length ? ` ${JSON.stringify(redact(fields))}` : ''}`
    : JSON.stringify(entry);
  (LEVELS[level] >= 30 ? process.stderr : process.stdout).write(`${line}\n`);
}
export const log = { debug: (m, f) => write('debug', m, f), info: (m, f) => write('info', m, f), warn: (m, f) => write('warn', m, f), error: (m, f) => write('error', m, f) };

// Express middleware: a request id on every response and one log line per request, without the query string or body.
let seq = 0;
export const requestLog = (req, res, next) => {
  const id = /^[\w-]{6,64}$/.test(req.get('x-request-id') ?? '') ? req.get('x-request-id') : `${Date.now().toString(36)}-${(seq++).toString(36)}`;
  const start = process.hrtime.bigint();
  req.id = id; res.set('X-Request-Id', id);
  res.on('finish', () => {
    if (req.path === '/api/health') return;   // uptime checks would flood the log
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    write(res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', 'request', { id, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms), user: userRef(req.user) });
  });
  next();
};
