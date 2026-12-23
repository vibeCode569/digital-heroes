// Payment gateway abstraction (PRD §05/08). Stripe is the primary provider;
// a mock gateway lets the full flow run with no keys (local/CI). Payment status
// is authoritative only after server-side verification (webhook for Stripe,
// direct confirm for mock). Raw card data never touches our server.

import Stripe from 'stripe';

export interface CreateIntentInput {
  orderId: string;
  amount: number; // pence, inc-VAT
  currency: string;
  customerEmail: string;
}

export interface IntentResult {
  provider: 'stripe' | 'mock';
  intentId: string;
  clientSecret: string; // used by the client SDK; for mock it's a sentinel
  status: 'requires_payment_method' | 'pending';
}

export interface Gateway {
  readonly name: 'stripe' | 'mock';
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
      status: 'requires_payment_method',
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
      status: 'pending',
    };
  }
}

export function gateway(): Gateway {
  const key = process.env.STRIPE_SECRET_KEY;
  if (key && key.startsWith('sk_')) return new StripeGateway(key);
  return new MockGateway();
}

export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith('sk_')) return null;
  return new Stripe(key, { apiVersion: '2024-12-18.acacia' as Stripe.LatestApiVersion });
}
