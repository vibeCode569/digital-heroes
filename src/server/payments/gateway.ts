// Payment gateway abstraction (PRD §05/08). Stripe and Razorpay are the real
// providers; a mock gateway lets the full flow run with no keys (local/CI).
// Payment status is authoritative only after server-side verification (webhook
// for Stripe, signature verify + webhook for Razorpay, direct confirm for mock).
// Raw card data never touches our server.

import Stripe from 'stripe';
import Razorpay from 'razorpay';

export type ProviderName = 'stripe' | 'razorpay' | 'mock';

export interface CreateIntentInput {
  orderId: string;
  amount: number; // minor units (pence/paise), inc-VAT
  currency: string;
  customerEmail: string;
}

export interface IntentResult {
  provider: ProviderName;
  intentId: string;
  // Used by the client SDK. Razorpay: the Razorpay order id. Mock: a sentinel.
  clientSecret: string;
  publicKey: string; // publishable key for the client SDK; empty for mock
  status: 'requires_payment_method' | 'pending';
}

export interface Gateway {
  readonly name: ProviderName;
  createIntent(input: CreateIntentInput): Promise<IntentResult>;
}

class StripeGateway implements Gateway {
  readonly name = 'stripe' as const;
  private stripe: Stripe;
  constructor(secret: string) {
    this.stripe = new Stripe(secret, { apiVersion: '2024-12-18.acacia' as Stripe.LatestApiVersion });
  }
  async createIntent(input: CreateIntentInput): Promise<IntentResult> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount: input.amount,
        currency: input.currency.toLowerCase(),
        receipt_email: input.customerEmail,
        metadata: { orderId: input.orderId },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: `order_${input.orderId}` }, // prevents duplicate intents (§08)
    );
    return {
      provider: 'stripe',
      intentId: intent.id,
      clientSecret: intent.client_secret ?? '',
      publicKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
      status: 'requires_payment_method',
    };
  }
}

// The order's currency is passed through unchanged (decision RZP-1). Non-INR
// orders need International Payments enabled on the Razorpay account.
class RazorpayGateway implements Gateway {
  readonly name = 'razorpay' as const;
  private razorpay: Razorpay;
  constructor(private keyId: string, keySecret: string) {
    this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }
  async createIntent(input: CreateIntentInput): Promise<IntentResult> {
    let order: { id: string };
    try {
      order = await this.razorpay.orders.create({
        amount: input.amount,
        currency: input.currency.toUpperCase(),
        receipt: input.orderId,
        notes: { orderId: input.orderId },
        // Capture automatically, whatever the dashboard default is: a payment
        // left in "authorized" is never collected and gets refunded.
        payment: {
          capture: 'automatic',
          capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: 'normal' },
        },
      });
    } catch (e) {
      // The SDK rejects with a plain object, not an Error.
      const reason = (e as { error?: { description?: string } }).error?.description ?? 'unknown error';
      throw new Error(`Razorpay order creation failed: ${reason}`);
    }
    return {
      provider: 'razorpay',
      intentId: order.id,
      clientSecret: order.id,
      publicKey: this.keyId,
      status: 'pending',
    };
  }
}

// Mock gateway: no network. Produces a deterministic intent id and a sentinel
// client secret; the /api/checkout/confirm route marks it succeeded/failed.
class MockGateway implements Gateway {
  readonly name = 'mock' as const;
  async createIntent(input: CreateIntentInput): Promise<IntentResult> {
    return {
      provider: 'mock',
      intentId: `mock_${input.orderId}`,
      clientSecret: `mock_secret_${input.orderId}`,
      publicKey: '',
      status: 'pending',
    };
  }
}

function stripeKey(): string | null {
  const key = process.env.STRIPE_SECRET_KEY;
  return key && key.startsWith('sk_') ? key : null;
}

function razorpayKeys(): { keyId: string; keySecret: string } | null {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  return keyId && keyId.startsWith('rzp_') && keySecret ? { keyId, keySecret } : null;
}

/**
 * Select the gateway from PAYMENT_PROVIDER (auto | stripe | razorpay | mock).
 * An explicitly named provider with missing keys, or an unknown value, throws:
 * falling back to the mock gateway there would let orders be "paid" for free.
 */
export function gateway(): Gateway {
  const choice = (process.env.PAYMENT_PROVIDER || 'auto').trim().toLowerCase();
  const rzp = razorpayKeys();
  const stripe = stripeKey();

  switch (choice) {
    case 'mock':
      return new MockGateway();
    case 'razorpay':
      if (!rzp) throw new Error('PAYMENT_PROVIDER=razorpay but RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set.');
      return new RazorpayGateway(rzp.keyId, rzp.keySecret);
    case 'stripe':
      if (!stripe) throw new Error('PAYMENT_PROVIDER=stripe but STRIPE_SECRET_KEY is not set.');
      return new StripeGateway(stripe);
    case 'auto':
      if (rzp) return new RazorpayGateway(rzp.keyId, rzp.keySecret);
      if (stripe) return new StripeGateway(stripe);
      return new MockGateway();
    default:
      throw new Error(`Unknown PAYMENT_PROVIDER "${choice}". Use auto, stripe, razorpay or mock.`);
  }
}

export function stripeClient(): Stripe | null {
  const key = stripeKey();
  if (!key) return null;
  return new Stripe(key, { apiVersion: '2024-12-18.acacia' as Stripe.LatestApiVersion });
}

export function razorpayClient(): Razorpay | null {
  const keys = razorpayKeys();
  if (!keys) return null;
  return new Razorpay({ key_id: keys.keyId, key_secret: keys.keySecret });
}
