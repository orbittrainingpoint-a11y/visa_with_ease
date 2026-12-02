// Razorpay checkout for the visa marketplace. No SDK dependency — Razorpay's order-create and
// payment-verification steps are a plain REST call + an HMAC check, both doable with Node's
// built-in fetch/crypto, so this doesn't add a new package to the repo.
//
// "Real when configured, honest no-op otherwise", same as every other payment/email/storage
// integration in this codebase: every function here returns null/false rather than throwing when
// RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET aren't set, so the calling route can fail closed with a
// clear "not yet configured" response instead of a 500.

import { createHmac, timingSafeEqual } from 'node:crypto';

export function isRazorpayConfigured(): boolean {
  return !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

/** The key id (not secret) the frontend needs to initialize Razorpay's checkout.js widget. */
export function razorpayKeyId(): string | undefined {
  return process.env.RAZORPAY_KEY_ID;
}

export async function createRazorpayOrder(amount: number, currency: string, receipt: string): Promise<{ id: string } | null> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  try {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Basic ${auth}` },
      // Razorpay wants the amount in the smallest currency unit (paise/fils) — every Razorpay
      // integration multiplies the major-unit price by 100 the same way.
      body: JSON.stringify({ amount: Math.round(amount * 100), currency, receipt }),
    });
    if (!res.ok) {
      console.warn('[razorpay] order creation failed:', res.status, await res.text().catch(() => ''));
      return null;
    }
    const data = (await res.json()) as { id: string };
    return { id: data.id };
  } catch (err) {
    console.warn('[razorpay] order creation request failed:', (err as Error).message);
    return null;
  }
}

/** HMAC-SHA256 of "order_id|payment_id" keyed with the secret — Razorpay's documented checkout
 *  verification step. Constant-time compare so this can't be timed to leak the right signature. */
export function verifyRazorpaySignature(razorpayOrderId: string, razorpayPaymentId: string, signature: string): boolean {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) return false;
  const expected = createHmac('sha256', keySecret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}
