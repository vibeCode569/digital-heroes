import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateway } from '@/server/payments/gateway';
import { verifyRazorpaySignature } from '@/server/payments/razorpay';

const rzp = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'secret' };
const stripe = { STRIPE_SECRET_KEY: 'sk_test_x' };

function env(vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

describe('gateway() selector', () => {
  beforeEach(() => env({ PAYMENT_PROVIDER: '', STRIPE_SECRET_KEY: '', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' }));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['auto', {}, 'mock'],
    ['auto', stripe, 'stripe'],
    ['auto', rzp, 'razorpay'],
    ['auto', { ...stripe, ...rzp }, 'razorpay'],
    ['', stripe, 'stripe'],
    ['stripe', { ...stripe, ...rzp }, 'stripe'],
    ['razorpay', { ...stripe, ...rzp }, 'razorpay'],
    ['mock', { ...stripe, ...rzp }, 'mock'],
  ])('PAYMENT_PROVIDER=%j with %o selects %s', (provider, keys, expected) => {
    env({ ...(keys as Record<string, string>), PAYMENT_PROVIDER: provider });
    expect(gateway().name).toBe(expected);
  });

  it.each(['stripe', 'razorpay', 'razorpy'])('refuses to fall back to mock for %s without keys', (provider) => {
    env({ PAYMENT_PROVIDER: provider });
    expect(() => gateway()).toThrow(/PAYMENT_PROVIDER/);
  });
});

describe('razorpay signature', () => {
  const sig = createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');

  it('accepts a matching signature', () => {
    expect(verifyRazorpaySignature('order_1|pay_1', sig, 'secret')).toBe(true);
  });
  it('rejects a tampered payload, wrong secret, or empty values', () => {
    expect(verifyRazorpaySignature('order_2|pay_1', sig, 'secret')).toBe(false);
    expect(verifyRazorpaySignature('order_1|pay_1', sig, 'other')).toBe(false);
    expect(verifyRazorpaySignature('order_1|pay_1', 'short', 'secret')).toBe(false);
    expect(verifyRazorpaySignature('order_1|pay_1', sig, '')).toBe(false);
  });
});
