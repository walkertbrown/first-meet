// Stripe (plan 5.12, 5.13, #stripe-test): Checkout Sessions, reading one back, refunds, and the webhook's
// signature. Plain fetch to Stripe's REST API, form-encoded, so there's no SDK to keep up with.
// STRIPE_SECRET_KEY (test mode during the contest), STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_BLOCK, STRIPE_PRICE_SEASON.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Plan } from '@/lib/join';

export type CheckoutSession = {
  id: string;
  status: string | null;
  payment_status: string;
  client_reference_id: string | null;
  payment_intent: string | null;
  metadata: Record<string, string>;
};

export interface StripeApi {
  createCheckout(o: { plan: Plan; email: string; pendingId: string; origin: string; cancelPath?: string }): Promise<{ id: string; url: string }>;
  getCheckout(id: string): Promise<CheckoutSession | null>;
  /** Idempotent per Checkout Session: a second call returns the same refund. */
  refund(o: { paymentIntent: string; sessionId: string }): Promise<{ ok: true; refundId: string } | { ok: false; error: string }>;
}

const API = 'https://api.stripe.com/v1';

export const stripeTestMode = (env = process.env) => /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? '');
export const priceFor = (plan: Plan, env = process.env) => (plan === 'block' ? env.STRIPE_PRICE_BLOCK : env.STRIPE_PRICE_SEASON);

function form(o: Record<string, string>) {
  return new URLSearchParams(o).toString();
}

export function realStripe(key: string, env = process.env): StripeApi {
  const call = async (method: 'GET' | 'POST', path: string, body?: Record<string, string>, idem?: string) => {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        ...(idem ? { 'idempotency-key': idem } : {}),
      },
      body: body ? form(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j: j as Record<string, unknown> & { error?: { message?: string } } };
  };
  return {
    async createCheckout({ plan, email, pendingId, origin, cancelPath = '/join/pay?cancelled=1' }) {
      const price = priceFor(plan, env);
      if (!price) throw new Error(`no Stripe price for ${plan}`);
      const r = await call('POST', '/checkout/sessions', {
        mode: 'payment',
        'line_items[0][price]': price,
        'line_items[0][quantity]': '1',
        customer_email: email,
        client_reference_id: pendingId,
        'metadata[plan]': plan,
        'metadata[pending_id]': pendingId,
        success_url: `${origin}/welcome?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${cancelPath}`,
      });
      if (!r.ok) throw new Error(`Stripe checkout ${r.status}: ${r.j.error?.message ?? ''}`);
      return { id: String(r.j.id), url: String(r.j.url) };
    },
    async getCheckout(id) {
      if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return null;
      const r = await call('GET', `/checkout/sessions/${id}`);
      if (!r.ok) return null;
      return r.j as unknown as CheckoutSession;
    },
    async refund({ paymentIntent, sessionId }) {
      const r = await call('POST', '/refunds', { payment_intent: paymentIntent, 'metadata[reason]': 'already_in', 'metadata[session_id]': sessionId }, `refund-${sessionId}`);
      if (!r.ok) return { ok: false, error: `${r.status} ${r.j.error?.message ?? ''}`.trim() };
      return { ok: true, refundId: String(r.j.id) };
    },
  };
}

let forTests: StripeApi | null | undefined;
/** Tests put a stand-in here; null means "no Stripe". */
export function setStripeForTests(s: StripeApi | null | undefined) { forTests = s; }

export function stripe(env = process.env): StripeApi | null {
  if (forTests !== undefined) return forTests;
  // Test mode only during the contest (plan 2, #stripe-signin): a live key is treated as no key, so nothing is charged.
  return stripeTestMode(env) ? realStripe(env.STRIPE_SECRET_KEY!, env) : null;
}

// ---------- the webhook's signature (Stripe's scheme: "t=<unix>,v1=<hex hmac of `${t}.${payload}`>") ----------

export const WEBHOOK_TOLERANCE_S = 300;

export function signWebhook(payload: string, secret: string, now = Math.floor(Date.now() / 1000)) {
  return `t=${now},v1=${createHmac('sha256', secret).update(`${now}.${payload}`).digest('hex')}`;
}

export function verifyWebhook(payload: string, header: string | null, secret: string | undefined, now = Math.floor(Date.now() / 1000)): boolean {
  if (!secret || !header) return false;
  const parts = header.split(',').map(p => p.split('=') as [string, string]);
  const t = parts.find(([k]) => k === 't')?.[1] ?? '';
  if (!/^\d{9,11}$/.test(t) || Math.abs(now - Number(t)) > WEBHOOK_TOLERANCE_S) return false;
  const want = createHmac('sha256', secret).update(`${t}.${payload}`).digest();
  return parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/.test(v ?? '') && timingSafeEqual(want, Buffer.from(v, 'hex')));
}
