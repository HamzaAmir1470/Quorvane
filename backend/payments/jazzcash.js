// JazzCash hosted checkout ("page redirection", version 1.1). The browser posts a signed form to JazzCash, the shopper
// pays with their JazzCash wallet, a card or a voucher, and JazzCash posts the signed result back to our return URL.
// Built from JazzCash's public integration guide. Confirm field names against the guide in your sandbox merchant portal.
import { createHmac, timingSafeEqual } from 'node:crypto';
const URLS = { sandbox: 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/', live: 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/' };
const env = () => ({ merchant: process.env.JAZZCASH_MERCHANT_ID, password: process.env.JAZZCASH_PASSWORD, salt: process.env.JAZZCASH_INTEGRITY_SALT });
export const id = 'jazzcash', label = 'JazzCash', currencies = ['PKR'];
export const configured = () => { const e = env(); return !!(e.merchant && e.password && e.salt); };

// pp_SecureHash: HMAC-SHA256, keyed with the integrity salt, of the salt followed by every non-empty pp_ value
// (pp_SecureHash itself excluded), ordered by field name, joined with "&". Upper-case hex.
export function secureHash(fields, salt) {
  const values = Object.keys(fields).filter(k => k.startsWith('pp_') && k !== 'pp_SecureHash' && fields[k] !== '' && fields[k] != null).sort().map(k => fields[k]);
  return createHmac('sha256', salt).update([salt, ...values].join('&')).digest('hex').toUpperCase();
}
// JazzCash expects Pakistan time as yyyyMMddHHmmss.
const pkt = t => new Date(t + 5 * 36e5).toISOString().replace(/\D/g, '').slice(0, 14);

export function start({ order, returnUrl, mode, now = Date.now() }) {
  const e = env();
  const fields = {
    pp_Version: '1.1', pp_TxnType: '', pp_Language: 'EN', pp_MerchantID: e.merchant, pp_SubMerchantID: '', pp_Password: e.password,
    pp_BankID: '', pp_ProductID: '', pp_TxnRefNo: order._id, pp_Amount: String(Math.round(order.amount * 100)), pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: pkt(now), pp_BillReference: order._id, pp_Description: `Quorvane ${order.planName} plan`.slice(0, 100),
    pp_TxnExpiryDateTime: pkt(now + 864e5), pp_ReturnURL: returnUrl, ppmpf_1: order.plan, ppmpf_2: '', ppmpf_3: '', ppmpf_4: '', ppmpf_5: '',
  };
  fields.pp_SecureHash = secureHash(fields, e.salt);
  return { form: { action: process.env.JAZZCASH_CHECKOUT_URL || URLS[mode], fields } };
}

// The return post: the hash must match and the response code must be a success (000, or 121 for some wallet payments).
export function verify(body) {
  const e = env(), got = String(body?.pp_SecureHash ?? '').toUpperCase(), want = secureHash(body ?? {}, e.salt);
  const signed = got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!signed) return { ok: false, reason: 'bad signature' };
  return { ok: ['000', '121'].includes(body.pp_ResponseCode), orderId: body.pp_TxnRefNo, amountMinor: +body.pp_Amount, ref: body.pp_RetreivalReferenceNo ?? body.pp_TxnRefNo, reason: body.pp_ResponseMessage ?? '' };
}
