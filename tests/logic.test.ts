import { describe, it, expect, vi } from 'vitest';
import { canTransition } from '@/server/orders/stateMachine';
import type { XeroInvoice } from '@/server/accounting/xero';
import { priceCart, createOrder } from '@/server/orders/service';
import { loadPricingProduct } from '@/server/pricing/resolve';
import type { PricingProduct } from '@/server/pricing/types';
import { GET as exportXero } from '@/app/api/admin/export/xero/route';
import { validateUpload } from '@/server/uploads/validate';

const { orderCreate, orderFindMany } = vi.hoisted(() => ({ orderCreate: vi.fn(), orderFindMany: vi.fn() }));
vi.mock('@/lib/db', () => {
  const order = { count: async () => 0, create: orderCreate, findMany: orderFindMany };
  orderCreate.mockResolvedValue({ id: 'order-1' });
  return { db: { order, $transaction: async (run: (tx: unknown) => unknown) => run({ order }) } };
});
vi.mock('@/server/pricing/resolve', () => ({ loadPricingProduct: vi.fn(), vatRate: () => 0.2 }));
vi.mock('@/server/auth/guard', () => ({ requireAdmin: vi.fn() }));

describe('order state machine', () => {
  it('allows the documented pipeline path', () => {
    expect(canTransition('QUOTE', 'ORDER')).toBe(true);
    expect(canTransition('ORDER', 'ARTWORK')).toBe(true);
    expect(canTransition('ARTWORK', 'PROOF')).toBe(true);
    expect(canTransition('PROOF', 'PRODUCTION')).toBe(true);
    expect(canTransition('PRODUCTION', 'COMPLETED')).toBe(true);
  });
  it('allows PROOF back to ARTWORK (revision)', () => {
    expect(canTransition('PROOF', 'ARTWORK')).toBe(true);
  });
  it('forbids skipping stages', () => {
    expect(canTransition('ORDER', 'PRODUCTION')).toBe(false);
    expect(canTransition('QUOTE', 'COMPLETED')).toBe(false);
    expect(canTransition('ARTWORK', 'COMPLETED')).toBe(false);
  });
  it('forbids leaving terminal states', () => {
    expect(canTransition('COMPLETED', 'PRODUCTION')).toBe(false);
    expect(canTransition('CANCELLED', 'ORDER')).toBe(false);
  });
});

// The export is tested through the real path: priceCart -> createOrder -> admin
// export route. Only the database, product loading and auth are faked.
describe('xero export reconciliation', () => {
  const product = (id: string, setupFee: number, volumeTiers: PricingProduct['volumeTiers'] = []): PricingProduct => ({
    id,
    name: id,
    basePrice: 37, // odd pence so discount and VAT rounding are exercised
    areaPricePerCm2: 0,
    setupFee,
    minQuantity: 1,
    maxQuantity: 100000,
    options: [],
    volumeTiers,
  });
  const catalogue = [
    product('plain', 0),
    product('volume', 1500, [{ minQty: 100, percentOff: 0.15 }]),
    product('setup', 999),
  ];
  const cartLine = (productId: string, quantity = 333) => ({ productId, quantity, selection: {} });
  const pence = (major: number) => Math.round(major * 100);

  async function exportOrder(lines: ReturnType<typeof cartLine>[], tierDiscount: number) {
    vi.mocked(loadPricingProduct).mockImplementation(async (id) => catalogue.find((p) => p.id === id) ?? null);
    const cart = await priceCart(lines, tierDiscount);
    await createOrder('user-1', cart);
    const data = orderCreate.mock.calls.at(-1)![0].data;
    orderFindMany.mockResolvedValue([
      {
        ...data,
        createdAt: new Date('2026-03-15T00:00:00Z'),
        user: { name: 'Acme', email: 'a@acme.test' },
        items: data.items.create.map((it: { productId: string }) => ({ ...it, product: { name: it.productId } })),
        invoice: null,
      },
    ]);
    const res = await exportXero();
    const body = await res.json();
    return { cart, inv: (body.data ?? body).Invoices[0] as XeroInvoice };
  }

  it.each([
    { name: 'no discount, no setup fee', lines: [cartLine('plain')], tier: 0, discounted: false, setupFee: 0 },
    { name: 'volume discount + setup fee', lines: [cartLine('volume')], tier: 0, discounted: true, setupFee: 1500 },
    { name: 'subscriber discount + setup fee', lines: [cartLine('setup')], tier: 0.1, discounted: true, setupFee: 999 },
    {
      name: 'multi-line cart with both discounts and two setup fees',
      lines: [cartLine('plain', 7), cartLine('volume'), cartLine('setup', 51)],
      tier: 0.1,
      discounted: true,
      setupFee: 2499,
    },
  ])('reconciles: $name', async ({ lines, tier, discounted, setupFee }) => {
    const { cart, inv } = await exportOrder(lines, tier);
    expect(cart.discount > 0).toBe(discounted);

    const lineSum = inv.LineItems.reduce((sum, l) => sum + pence(l.LineAmount), 0);
    expect(lineSum).toBe(cart.subtotal - cart.discount);
    expect(pence(inv.SubTotal)).toBe(cart.subtotal - cart.discount);
    expect(pence(inv.TotalTax)).toBe(cart.vat);
    expect(pence(inv.Total)).toBe(cart.total);
    expect(pence(inv.Total)).toBe(pence(inv.SubTotal) + pence(inv.TotalTax));

    for (const l of inv.LineItems) expect(l.Quantity * pence(l.UnitAmount)).toBe(pence(l.LineAmount));
    const amounts = (description: string) =>
      inv.LineItems.filter((l) => l.Description === description).map((l) => pence(l.LineAmount));
    expect(amounts('Discount')).toEqual(discounted ? [-cart.discount] : []);
    expect(amounts('Setup fee')).toEqual(setupFee ? [setupFee] : []);
  });
});

describe('upload validation (magic bytes)', () => {
  it('accepts a PNG by signature', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const r = validateUpload('logo.png', png);
    expect(r.ok).toBe(true);
    expect(r.format).toBe('png');
  });
  it('accepts a PDF and flags a PDF-wrapped .ai for manual check', () => {
    const pdf = Buffer.from('%PDF-1.7\n...');
    expect(validateUpload('art.pdf', pdf).format).toBe('pdf');
    const ai = validateUpload('art.ai', pdf);
    expect(ai.format).toBe('ai');
    expect(ai.requiresManualCheck).toBe(true);
  });
  it('accepts an SVG by content', () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(validateUpload('art.svg', svg).format).toBe('svg');
  });
  it('rejects an unknown binary', () => {
    const r = validateUpload('x.bin', Buffer.from([0x00, 0x01, 0x02, 0x03]));
    expect(r.ok).toBe(false);
  });
  it('rejects an oversize file', () => {
    const big = Buffer.alloc(26 * 1024 * 1024, 1);
    big[0] = 0x89; // even a valid-looking header is rejected on size
    const r = validateUpload('big.png', big);
    expect(r.ok).toBe(false);
  });
});
