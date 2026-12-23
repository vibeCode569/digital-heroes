import { describe, it, expect } from 'vitest';
import { canTransition } from '@/server/orders/stateMachine';
import { toXeroInvoice } from '@/server/accounting/xero';
import { validateUpload } from '@/server/uploads/validate';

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

describe('xero mapping', () => {
  it('maps an order to a balanced Xero invoice', () => {
    const inv = toXeroInvoice(
      {
        humanId: 'DH-2026-000001',
        currency: 'GBP',
        subtotal: 10000, // £100 ex-VAT
        discount: 1000, // £10
        vat: 1800, // 20% of £90
        total: 10800, // £108
        createdAt: new Date('2026-03-15T00:00:00Z'),
        customerName: 'Acme',
        customerEmail: 'a@acme.test',
        lines: [{ description: 'Stickers', quantity: 100, unitPrice: 100, lineTotal: 10000 }],
      },
      'INV-DH-2026-000001',
    );
    expect(inv.SubTotal).toBe(90); // 100 - 10
    expect(inv.TotalTax).toBe(18);
    expect(inv.Total).toBe(108);
    // discount appears as a negative line
    expect(inv.LineItems.some((l) => l.LineAmount < 0)).toBe(true);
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
