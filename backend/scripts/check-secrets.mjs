// Fails when a folder holds something that looks like a real secret: .env files, private keys, tokens, or filled-in
// passwords in example files. Usage: node scripts/check-secrets.mjs <folder>   (CI runs it on every push)
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, basename } from 'node:path';
const root = process.argv[2] || '.';
const SKIP = new Set(['node_modules', '.next', '.git', 'history', 'backups', 'coverage']);
const BAD_NAMES = [/^\.env(\..+)?$/, /\.pem$/, /^id_(rsa|ed25519)$/, /\.p12$/, /\.qvbak\.gz(\.enc)?$/];
const OK_NAMES = [/\.example$/, /^\.env\.example$/];
const PATTERNS = [
  ['private key', /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Anthropic or OpenAI key', /\bsk-(ant-)?[A-Za-z0-9_-]{30,}/],
  ['Stripe key', /\b[sr]k_live_[A-Za-z0-9]{20,}/],
  ['MongoDB password in a URL', /mongodb(\+srv)?:\/\/(?!user:pass@)[^\s:@/]+:[^\s@/]{6,}@/],
];
// In example env files every secret-looking variable must stay empty or obviously fake.
const SECRET_VAR = /^(\w*(SECRET|TOKEN|PASS|PASSWORD|API_KEY|PRIVATE)\w*)=(.+)$/;
const FAKE = /^(|same-long-random-value-as-web|another-long-random-value|changeme|your-.*|<.*>|x+)$/i;
const findings = [];
async function walk(dir) {
  for (const name of await readdir(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name), info = await stat(path);
    if (info.isDirectory()) { await walk(path); continue; }
    const rel = relative(root, path);
    if (BAD_NAMES.some(r => r.test(name)) && !OK_NAMES.some(r => r.test(name))) { findings.push([rel, 'file that should never be shared']); continue; }
    if (info.size > 2_000_000 || /\.(png|jpe?g|gif|ico|woff2?|zip|gz)$/i.test(name)) continue;
    const text = await readFile(path, 'utf8').catch(() => '');
    for (const [label, re] of PATTERNS) if (re.test(text)) findings.push([rel, label]);
    if (/\.example$/.test(name)) for (const line of text.split('\n')) { const m = line.trim().match(SECRET_VAR); if (m && !FAKE.test(m[3].trim())) findings.push([rel, `${m[1]} has a value in an example file`]); }
  }
}
await walk(root);
if (findings.length) { for (const [f, why] of findings) console.error(`Possible secret: ${f} (${why})`); process.exit(1); }
console.log(`No secrets found in ${basename(join(process.cwd(), root))}.`);
