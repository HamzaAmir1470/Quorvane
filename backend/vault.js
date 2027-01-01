// API secrets are stored encrypted (AES-256-GCM) with KEY_SECRET and are never sent back to the browser.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
const key = () => { if ((process.env.KEY_SECRET ?? '').length < 32) throw Object.assign(new Error(), { status: 500, detail: 'Set KEY_SECRET (32+ characters) on the server.' }); return createHash('sha256').update(process.env.KEY_SECRET).digest(); };
export function seal(text) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function unseal(data) {
  const b = Buffer.from(data, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const openKeys = doc => Object.fromEntries(Object.entries(doc?.keys ?? {}).map(([m, k]) => [m, { key: k.key, secret: unseal(k.secret) }]));
