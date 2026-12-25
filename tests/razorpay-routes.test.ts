// Verify + webhook routes against an in-memory stand-in for the database.
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { payment: {} as any, order: {} as any, events: [] as any[] };
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([k, v]: [string, any]) =>
      v?.notIn ? !v.notIn.includes(row[k]) : row[k] === v,
    );
  const table = (key: 'payment' | 'order') => ({
    findUnique: async ({ where }: any) => (matches(state[key], where) ? { ...state[key] } : null),
    updateMany: async ({ where, data }: any) => {
      if (!matches(state[key], where)) return { count: 0 };
      Object.assign(state[key], JSON.parse(JSON.stringify(data)));
      return { count: 1 };
    },
  });
  const db = {
    payment: table('payment'),
    order: table('order'),
    orderStatusEvent: { create: async ({ data }: any) => void state.events.push(data) },
    $transaction: async (fn: any) => fn(db),
  };
  return { state, db, notify: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/server/notify', () => ({ notifyOrderEvent: h.notify }));
vi.mock('@/server/auth/guard', () => ({
  requireOrderOwner: vi.fn(),
  AuthError: class extends Error {},
}));

import { POST as webhook } from '@/app/api/razorpay/webhook/route';
import { POST as verify } from '@/app/api/razorpay/verify/route';

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('hex');

function hook(event: string, entity: object = {}, secret = 'hook') {
  const raw = JSON.stringify({
    event,
    payload: { payment: { entity: { order_id: 'order_rzp', amount: 1080, currency: 'GBP', ...entity } } },
  });
  return webhook(
    new Request('http://x', { method: 'POST', body: raw, headers: { 'x-razorpay-signature': sign(raw, secret) } }),
  );
}

function confirm(rzpOrder = 'order_rzp', signature = sign(`${rzpOrder}|pay_1`, 'key')) {
  return verify(
    new Request('http://x', {
      method: 'POST',
      body: JSON.stringify({
        orderId: 'o1',
        razorpay_order_id: rzpOrder,
        razorpay_payment_id: 'pay_1',
        razorpay_signature: signature,
      }),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_x');
  vi.stubEnv('RAZORPAY_KEY_SECRET', 'key');
  vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', 'hook');
  h.state.payment = {
    orderId: 'o1', intentId: 'order_rzp', provider: 'razorpay', status: 'PENDING', amount: 1080, currency: 'GBP',
  };
  h.state.order = { id: 'o1', status: 'ORDER' };
  h.state.events = [];
  h.notify.mockClear();
});

describe('razorpay settlement', () => {
  it('advances the order once across verify, both webhooks and a redelivery', async () => {
    expect((await confirm()).status).toBe(200);
    for (const e of ['payment.captured', 'order.paid', 'payment.captured']) {
      expect((await hook(e)).status).toBe(200);
    }
    expect(h.state.payment.status).toBe('SUCCEEDED');
    expect(h.state.payment.rawEvent.event).toBe('payment.captured');
    expect(h.state.order.status).toBe('ARTWORK');
    expect(h.state.events).toHaveLength(1);
  });

  it('allows a failed attempt to succeed, and never downgrades afterwards', async () => {
    await hook('payment.failed');
    expect(h.state.payment.status).toBe('FAILED');
    expect(h.state.order.status).toBe('ORDER');
    await hook('payment.captured');
    await hook('payment.failed');
    expect(h.state.payment.status).toBe('SUCCEEDED');
  });

  it('leaves an order in revision (PROOF) alone', async () => {
    h.state.order.status = 'PROOF';
    await hook('payment.captured');
    expect(h.state.order.status).toBe('PROOF');
  });

  it('rejects bad signatures, foreign order ids and wrong amounts', async () => {
    expect((await hook('payment.captured', {}, 'wrong')).status).toBe(400);
    expect((await confirm('order_rzp', 'bad')).status).toBe(400);
    expect((await confirm('order_cheap')).status).toBe(400); // validly signed, other order
    await hook('payment.captured', { amount: 1 });
    await hook('payment.captured', { currency: 'INR' });
    expect(h.state.payment.status).toBe('PENDING');
    expect(h.notify).not.toHaveBeenCalled();
  });
});
