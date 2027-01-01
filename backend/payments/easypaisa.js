// Easypaisa hosted checkout (Easypay). Three steps: the browser posts an encrypted request to Index.jsf, Easypaisa posts an
// auth_token back to us, we send the browser on to Confirm.jsf with it, and Easypaisa redirects to us with the outcome.
// The redirect is not signed, so the result is always confirmed server to server with the transaction inquiry API.
// Built from Easypaisa's public merchant guide. Confirm field names against the guide your Easypaisa account manager sends.
import { createCipheriv } from 'node:crypto';
const HOSTS = { sandbox: 'https://easypaystg.easypaisa.com.pk', live: 'https://easypay.easypaisa.com.pk' };
const host = mode => process.env.EASYPAISA_HOST || HOSTS[mode];
const env = () => ({ store: process.env.EASYPAISA_STORE_ID, key: process.env.EASYPAISA_HASH_KEY, user: process.env.EASYPAISA_USERNAME, pass: process.env.EASYPAISA_PASSWORD, account: process.env.EASYPAISA_ACCOUNT_NUM });
export const id = 'easypaisa', label = 'Easypaisa', currencies = ['PKR'];
// The inquiry credentials are required: without them a payment could not be confirmed, so the provider stays off.
export const configured = () => { const e = env(); return !!(e.store && e.key && e.user && e.pass && e.account); };

// merchantHashedReq: AES-128-ECB (PKCS#5 padding) of the request fields as key=value pairs ordered by name, joined with "&",
// keyed with the 16-character hash key, then base64.
export function hashRequest(fields, key) {
  const text = Object.keys(fields).sort().map(k => `${k}=${fields[k]}`).join('&');
  const c = createCipheriv('aes-128-ecb', Buffer.from(key, 'utf8'), null);
  return Buffer.concat([c.update(text, 'utf8'), c.final()]).toString('base64');
}
const stamp = t => { const d = new Date(t + 5 * 36e5).toISOString(); return `${d.slice(0, 10).replace(/-/g, '')} ${d.slice(11, 19).replace(/:/g, '')}`; };

export function start({ order, returnUrl, mode, now = Date.now() }) {
  const e = env();
  const fields = { amount: order.amount.toFixed(1), autoRedirect: '1', expiryDate: stamp(now + 864e5), orderRefNum: order._id, paymentMethod: 'MA_PAYMENT_METHOD', postBackURL: returnUrl, storeId: e.store };
  return { form: { action: `${host(mode)}/easypay/Index.jsf`, fields: { ...fields, merchantHashedReq: hashRequest(fields, e.key) } } };
}
// Step 2: the page that sends the browser from our return URL on to Easypaisa's confirm page.
export const confirmForm = (token, returnUrl, mode) => ({ action: `${host(mode)}/easypay/Confirm.jsf`, fields: { auth_token: token, postBackURL: returnUrl } });

// Asks Easypaisa whether the order was paid. Returns { ok, amountMinor, ref } or { ok: false, reason }.
export async function inquire(orderId, mode, fetchImpl = fetch) {
  const e = env();
  const r = await fetchImpl(`${host(mode)}/easypay-service/rest/v4/inquire-transaction`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'application/json', Credentials: Buffer.from(`${e.user}:${e.pass}`).toString('base64') },
    body: JSON.stringify({ orderId, storeId: e.store, accountNum: e.account }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.responseCode !== '0000') return { ok: false, reason: d.responseDesc ?? `inquiry failed (${r.status})` };
  return { ok: d.transactionStatus === 'PAID', amountMinor: Math.round(+d.transactionAmount * 100), ref: d.transactionId ?? orderId, reason: d.transactionStatus ?? '' };
}
