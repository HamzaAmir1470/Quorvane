import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { verifyGoogle, resetGoogleKeys, auth } from '../auth.js';

// A test key pair stands in for Google's signing keys. No request goes to Google.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const fakeGoogle = async () => ({ ok: true, headers: { get: () => 'public, max-age=600' }, json: async () => ({ keys: [jwk] }) });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (claims, kid = 'k1', key = privateKey) => {
  const h = b64({ alg: 'RS256', kid, typ: 'JWT' }), p = b64(claims);
  return `${h}.${p}.${createSign('RSA-SHA256').update(`${h}.${p}`).sign(key).toString('base64url')}`;
};
const now = Date.parse('2027-01-01T10:00:00Z');
const good = { iss: 'https://accounts.google.com', aud: 'web-id.apps.googleusercontent.com', exp: now / 1000 + 600, email: 'Me@Gmail.com', email_verified: true };

test('a genuine Google ID token is accepted, for any listed client id', async () => {
  process.env.GOOGLE_CLIENT_ID = 'web-id.apps.googleusercontent.com, android-id.apps.googleusercontent.com';
  resetGoogleKeys();
  assert.equal(await verifyGoogle(token(good), { fetchImpl: fakeGoogle, now }), 'me@gmail.com');
  assert.equal(await verifyGoogle(token({ ...good, aud: 'android-id.apps.googleusercontent.com' }), { fetchImpl: fakeGoogle, now }), 'me@gmail.com');
});

test('forged, expired, unverified or wrong-app tokens are refused with a clear reason', async () => {
  process.env.GOOGLE_CLIENT_ID = 'web-id.apps.googleusercontent.com';
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const bad = async (t, re) => assert.rejects(verifyGoogle(t, { fetchImpl: fakeGoogle, now }), e => re.test(e.detail));
  await bad(token(good, 'k1', other), /valid sign-in/);
  await bad(token({ ...good, aud: 'someone-else.apps.googleusercontent.com' }), /another app/);
  await bad(token({ ...good, exp: now / 1000 - 3600 }), /expired/);
  await bad(token({ ...good, email_verified: false }), /verified email/);
  await bad(token({ ...good, iss: 'evil.example' }), /did not come from Google/);
  await bad('not-a-token', /valid sign-in/);
  delete process.env.GOOGLE_CLIENT_ID;
  await bad(token(good), /not set up on the server/);
});

test('a Google sign-in creates a verified account, and respects ALLOWED_EMAILS', async () => {
  process.env.GOOGLE_CLIENT_ID = 'web-id.apps.googleusercontent.com';
  const rows = {};
  const users = { findOne: async q => rows[q._id] ?? null, updateOne: async (q, u) => { rows[q._id] = { ...rows[q._id], ...u.$set }; } };
  globalThis.fetch = fakeGoogle; resetGoogleKeys();
  const fresh = { ...good, exp: Date.now() / 1000 + 600 };
  process.env.ALLOWED_EMAILS = 'me@gmail.com';
  assert.deepEqual(await auth('google', { idToken: token(fresh) }, users), { email: 'me@gmail.com' });
  assert.equal(rows['me@gmail.com'].verified, true);
  process.env.ALLOWED_EMAILS = 'someone@else.com';
  await assert.rejects(auth('google', { idToken: token(fresh) }, users), e => e.status === 403 && /ALLOWED_EMAILS/.test(e.detail));
});
