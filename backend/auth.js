// Email + password with emailed code, and Google sign-in. Only ALLOWED_EMAILS may use the app.
import { scrypt, randomBytes, randomInt, createHash, timingSafeEqual, createVerify, createPublicKey } from 'node:crypto';
import { promisify } from 'node:util';
import nodemailer from 'nodemailer';
const kdf = promisify(scrypt), sha = x => createHash('sha256').update(x).digest('hex');
const same = (a, b) => a?.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const allowed = email => (process.env.ALLOWED_EMAILS ?? '').toLowerCase().split(',').map(x => x.trim()).some(x => x === '*' || x === email);
const hash = async (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${(await kdf(pw, salt, 64)).toString('hex')}`;
const send = (to, code) => nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: +process.env.SMTP_PORT === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
  .sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject: 'Your Quorvane code', text: `Your code is ${code}. It expires in 15 minutes. Ignore this if you did not sign up.` });
const bad = (status, detail) => Object.assign(new Error(), { status, detail });

// Google ID tokens are verified here: RS256 signature against Google's published keys, issuer, audience (one of the
// client ids in GOOGLE_CLIENT_ID, comma separated, so a web and an Android id can both be allowed), expiry and a
// verified email. Keys are cached for as long as Google's Cache-Control allows.
let jwks = { keys: [], until: 0 };
async function googleKeys(fetchImpl = fetch, now = Date.now()) {
  if (jwks.until > now && jwks.keys.length) return jwks.keys;
  const r = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw bad(502, 'Could not reach Google to check the sign-in. Try again.');
  const age = +(/max-age=(\d+)/.exec(r.headers?.get?.('cache-control') ?? '')?.[1] ?? 3600);
  jwks = { keys: (await r.json()).keys ?? [], until: now + age * 1000 };
  return jwks.keys;
}
export const resetGoogleKeys = () => { jwks = { keys: [], until: 0 }; };
export async function verifyGoogle(idToken, { fetchImpl = fetch, now = Date.now() } = {}) {
  const ids = (process.env.GOOGLE_CLIENT_ID ?? '').split(',').map(x => x.trim()).filter(Boolean);
  if (!ids.length) throw bad(500, 'Google sign-in is not set up on the server. Set GOOGLE_CLIENT_ID in the engine\'s .env to the same client id as the web app.');
  const parts = String(idToken ?? '').split('.');
  if (parts.length !== 3) throw bad(401, 'Google did not send a valid sign-in. Try again.');
  let head, claims;
  try { head = JSON.parse(Buffer.from(parts[0], 'base64url')); claims = JSON.parse(Buffer.from(parts[1], 'base64url')); } catch { throw bad(401, 'Google did not send a valid sign-in. Try again.'); }
  if (head.alg !== 'RS256') throw bad(401, 'Google did not send a valid sign-in. Try again.');
  let jwk = (await googleKeys(fetchImpl, now)).find(k => k.kid === head.kid);
  if (!jwk) { resetGoogleKeys(); jwk = (await googleKeys(fetchImpl, now)).find(k => k.kid === head.kid); }   // Google rotated its keys
  if (!jwk) throw bad(401, 'Google did not send a valid sign-in. Try again.');
  const ok = createVerify('RSA-SHA256').update(`${parts[0]}.${parts[1]}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  if (!ok) throw bad(401, 'Google did not send a valid sign-in. Try again.');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw bad(401, 'This sign-in did not come from Google.');
  if (!ids.includes(claims.aud)) throw bad(401, 'This Google sign-in was made for another app. Check that GOOGLE_CLIENT_ID is the same on the engine and the web app.');
  if (!(claims.exp * 1000 > now - 60000)) throw bad(401, 'The Google sign-in expired. Try again.');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw bad(401, 'This Google account has no verified email address.');
  return String(claims.email ?? '').toLowerCase();
}

export async function auth(action, body, users) {
  if (action === 'google') {
    const email = await verifyGoogle(body.idToken);
    if (!allowed(email)) throw bad(403, 'This Google account is not on this server\'s allowed list. The owner can add it to ALLOWED_EMAILS.');
    // A Google sign-in creates the account on first use, already verified, so plans, trials and alerts work as for email sign-ups.
    await users.updateOne({ _id: email }, { $set: { verified: true, google: true, lastGoogle: new Date().toISOString() } }, { upsert: true });
    return { email };
  }
  const email = String(body.email ?? '').trim().toLowerCase(), password = String(body.password ?? ''), now = Date.now();
  const user = await users.findOne({ _id: email });
  if (action === 'signup') {
    if (password.length < 10 || password.length > 200) throw bad(400, 'Use a password of 10 to 200 characters.');
    // Same answer for every address, so the list of allowed emails is not revealed.
    if (allowed(email) && !user?.verified && !(user?.sent > now - 60000)) {
      const code = String(randomInt(1e6)).padStart(6, '0');
      await users.updateOne({ _id: email }, { $set: { password: await hash(password), code: sha(code), expires: now + 9e5, tries: 0, sent: now } }, { upsert: true });
      await send(email, code).catch(async e => {
        console.error('Email failed:', e.message);
        await users.updateOne({ _id: email }, { $set: { sent: 0 } });
        throw bad(502, 'Could not send the email. Check the SMTP settings on the server.');
      });
    }
    if (!allowed(email)) console.warn('Sign-up ignored: address is not in ALLOWED_EMAILS');
    return { ok: true };
  }
  if (action === 'verify') {
    const u = await users.findOneAndUpdate({ _id: email, expires: { $gt: now }, tries: { $lt: 5 } }, { $inc: { tries: 1 } });
    if (!u || !allowed(email) || !same(u.code, sha(String(body.code ?? '')))) throw bad(401, 'Wrong or expired code.');
    await users.updateOne({ _id: email }, { $set: { verified: true }, $unset: { code: '', expires: '' } });
    return { email };
  }
  if (action !== 'login') throw bad(404, 'Not found.');
  if (user?.lockUntil > now) throw bad(429, 'Too many attempts. Wait 10 minutes.');
  const ok = user?.verified && allowed(email) && password.length <= 200 && same(user.password, await hash(password, user.password.split(':')[0]));
  if (!ok) {
    if (user) await users.updateOne({ _id: email }, user.fails >= 4 ? { $set: { fails: 0, lockUntil: now + 6e5 } } : { $inc: { fails: 1 } });
    throw bad(401, 'Email or password is not correct.');
  }
  await users.updateOne({ _id: email }, { $set: { fails: 0 } });
  return { email };
}
