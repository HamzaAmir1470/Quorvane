// Database backups without extra tools: every collection is written as EJSON lines into one gzip file, optionally
// encrypted with BACKUP_PASSPHRASE (scrypt + AES-256-GCM). The users collection holds sealed API secrets and password
// hashes, so keep backups private and set a passphrase for any copy that leaves the server.
import { createGzip, gunzipSync } from 'node:zlib';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BSON } from 'mongodb';
const { EJSON } = BSON;
const MAGIC = Buffer.from('QVBK1');

function gzip(buf) {
  return new Promise((resolve, reject) => { const z = createGzip(), parts = []; z.on('data', d => parts.push(d)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject); z.end(buf); });
}
const keyFor = (pass, salt) => scryptSync(pass, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
export function encrypt(buf, pass) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyFor(pass, salt), iv);
  const body = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export function decrypt(buf, pass) {
  if (!buf.subarray(0, 5).equals(MAGIC)) throw new Error('This file is not an encrypted Quorvane backup.');
  if (!pass) throw new Error('This backup is encrypted. Set BACKUP_PASSPHRASE.');
  const salt = buf.subarray(5, 21), iv = buf.subarray(21, 33), tag = buf.subarray(33, 49), d = createDecipheriv('aes-256-gcm', keyFor(pass, salt), iv);
  d.setAuthTag(tag);
  try { return Buffer.concat([d.update(buf.subarray(49)), d.final()]); } catch { throw new Error('Wrong BACKUP_PASSPHRASE, or the file is damaged.'); }
}

// Returns the file contents and a summary. `db` is a MongoDB Db (or a test stand-in with the same calls).
export async function dump(db, { passphrase = '', now = new Date() } = {}) {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).filter(n => !n.startsWith('system.')).sort();
  const lines = [], counts = {};
  for (const name of names) {
    const docs = await db.collection(name).find({}).toArray();
    counts[name] = docs.length;
    for (const d of docs) lines.push(JSON.stringify({ c: name, d: EJSON.serialize(d, { relaxed: false }) }));
  }
  const header = JSON.stringify({ quorvane_backup: 1, created: now.toISOString(), collections: counts });
  const raw = Buffer.from([header, ...lines].join('\n') + '\n');
  const packed = await gzip(raw);
  return { data: passphrase ? encrypt(packed, passphrase) : packed, counts, sha256: createHash('sha256').update(raw).digest('hex'), encrypted: !!passphrase };
}

export function parse(buf, passphrase = '') {
  const packed = buf.subarray(0, 5).equals(MAGIC) ? decrypt(buf, passphrase) : buf;
  const lines = gunzipSync(packed).toString('utf8').split('\n').filter(Boolean);
  const header = JSON.parse(lines.shift() ?? '{}');
  if (header.quorvane_backup !== 1) throw new Error('This file is not a Quorvane backup.');
  const byName = {};
  for (const l of lines) { const { c, d } = JSON.parse(l); (byName[c] ??= []).push(EJSON.deserialize(d, { relaxed: true })); }
  for (const [name, n] of Object.entries(header.collections)) if ((byName[name]?.length ?? 0) !== n) throw new Error(`The backup is incomplete: ${name} has ${byName[name]?.length ?? 0} of ${n} documents.`);
  return { header, collections: byName };
}

// Puts documents back. Default: insert or replace each document by _id and leave others alone.
// replace: true empties each restored collection first, so it matches the backup exactly.
export async function restore(db, parsed, { replace = false, only = null } = {}) {
  const done = {};
  for (const [name, docs] of Object.entries(parsed.collections)) {
    if (only && !only.includes(name)) continue;
    const c = db.collection(name);
    if (replace) await c.deleteMany({});
    for (let i = 0; i < docs.length; i += 500) {
      const batch = docs.slice(i, i + 500);
      await c.bulkWrite(batch.map(d => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })), { ordered: false });
    }
    done[name] = docs.length;
  }
  return done;
}

// Writes a backup file into dir and deletes the oldest ones beyond `keep`.
export async function backupToDir(db, dir, { keep = 14, passphrase = '', now = new Date() } = {}) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const r = await dump(db, { passphrase, now });
  const name = `quorvane-${now.toISOString().replace(/[:.]/g, '-')}.qvbak.gz${r.encrypted ? '.enc' : ''}`;
  await writeFile(join(dir, name), r.data, { mode: 0o600 });
  const all = (await readdir(dir)).filter(f => /^quorvane-.*\.qvbak\.gz(\.enc)?$/.test(f)).sort();
  const removed = all.slice(0, Math.max(0, all.length - Math.max(1, keep)));
  for (const f of removed) await rm(join(dir, f));
  return { file: join(dir, name), ...r, data: undefined, removed };
}
export const readBackup = (file, passphrase) => readFile(file).then(b => parse(b, passphrase));
