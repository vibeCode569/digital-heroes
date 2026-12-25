import { describe, it, expect } from 'vitest';
import { computePrice } from '@/server/pricing/engine';
import type { PricingProduct } from '@/server/pricing/types';

// A representative product: a sticker with size (area) + material options and
// volume tiers. Mirrors the seed shape.
const product: PricingProduct = {
  id: 'p1',
  name: 'Vinyl Sticker',
  basePrice: 20, // 20p base per unit
  areaPricePerCm2: 2, // 2p per cm² per unit
  setupFee: 500, // £5 one-off
  minQuantity: 10,
  maxQuantity: 10000,
  options: [
    {
      id: 'size',
      kind: 'SIZE',
      label: 'Size',
      required: true,
      values: [
        { id: 's-small', label: '50×50mm', surcharge: 0, multiplier: 1, widthMm: 50, heightMm: 50 },
        { id: 's-large', label: '100×100mm', surcharge: 0, multiplier: 1, widthMm: 100, heightMm: 100 },
      ],
    },
    {
      id: 'material',
      kind: 'MATERIAL',
      label: 'Material',
      required: true,
      values: [
        { id: 'm-paper', label: 'Paper', surcharge: 0, multiplier: 1 },
        { id: 'm-vinyl', label: 'Vinyl', surcharge: 0, multiplier: 1.5 },
      ],
    },
  ],
  volumeTiers: [
    { minQty: 100, percentOff: 0.1 },
    { minQty: 500, percentOff: 0.2 },
  ],
};

describe('pricing engine', () => {
  it('computes base + area per unit', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-paper' },
      quantity: 10,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 50x50mm = 25 cm² * 2p = 50p area + 20p base = 70p per unit
    expect(r.unitPrice).toBe(70);
    // subtotal = 70p*10 + 500 setup = 1200p; no discount at qty 10
    expect(r.subtotal).toBe(1200);
    expect(r.discount).toBe(0);
    // VAT 20% of 1200 = 240; total 1440
    expect(r.vat).toBe(240);
    expect(r.total).toBe(1440);
  });

  it('applies material multiplier', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-vinyl' },
      quantity: 10,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // (20 base + 50 area) * 1.5 = 105p per unit
    expect(r.unitPrice).toBe(105);
  });

  it('scales area with size', () => {
    const r = computePrice({
      product,
      selection: { size: 's-large', material: 'm-paper' },
      quantity: 10,
      vatRate: 0.2,
    });
    if (!r.ok) throw new Error('expected ok');
    // 100x100 = 100 cm² * 2p = 200p area + 20 base = 220p
    expect(r.unitPrice).toBe(220);
  });

  it('applies the correct volume tier (highest qualifying)', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-paper' },
      quantity: 500,
      vatRate: 0.2,
    });
    if (!r.ok) throw new Error('expected ok');
    expect(r.discountPercent).toBe(0.2);
    // line = 70p*500 = 35000; discount 20% = 7000; setup 500 not discounted
    expect(r.discount).toBe(7000);
    expect(r.netExVat).toBe(35000 + 500 - 7000);
  });

  it('discount applies to line only, not setup fee', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-paper' },
      quantity: 100,
      vatRate: 0.2,
    });
    if (!r.ok) throw new Error('expected ok');
    const line = 70 * 100; // 7000
    expect(r.discount).toBe(Math.round(line * 0.1)); // 700
  });

  it('rejects quantity below minimum', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-paper' },
      quantity: 5,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('QUANTITY_RANGE');
  });

  it('rejects missing required option', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small' },
      quantity: 10,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('MISSING_REQUIRED_OPTION');
    expect(r.field).toBe('material');
  });

  it('rejects unknown option (tampering guard)', () => {
    const r = computePrice({
      product,
      selection: { size: 's-small', material: 'm-paper', hacked: 'x' },
      quantity: 10,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('UNKNOWN_OPTION');
  });

  it('rejects unknown value', () => {
    const r = computePrice({
      product,
      selection: { size: 'nope', material: 'm-paper' },
      quantity: 10,
      vatRate: 0.2,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('UNKNOWN_VALUE');
  });

  it('applies the subscriber discount after volume discount and before VAT', () => {
    const input = { product, selection: { size: 's-small', material: 'm-paper' }, quantity: 100, vatRate: 0.2 };
    const pub = computePrice(input);
    const sub = computePrice({ ...input, tierDiscountPercent: 0.05 });
    if (!pub.ok || !sub.ok) throw new Error('expected ok');
    // net after 10% volume discount: 7000 + 500 - 700 = 6800; 5% of that = 340
    expect(sub.tierDiscount).toBe(340);
    expect(sub.discount).toBe(1040);
    expect(sub.netExVat).toBe(6460);
    expect(sub.vat).toBe(1292);
    expect(sub.total).toBe(7752);
    expect(pub.tierDiscount).toBe(0);
    expect(pub.total).toBe(8160);
    expect(sub.breakdown.map((b) => b.label)).toContain('Subscriber discount (5%)');
  });
});
