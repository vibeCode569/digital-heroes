// Demo orders: tops every CUSTOMER and ADMIN test user up to 10 orders.
// Idempotent - users that already have >= 10 orders are left alone.
// Prices go through the real pricing engine, so totals match what checkout
// would produce. These are DEMO rows (no proofs / production files attached).
// Run: npm run db:seed-orders
/* eslint-disable no-console */
import { PrismaClient } from '@prisma/client';
import { computePrice } from '../src/server/pricing/engine';
import type { PricingProduct } from '../src/server/pricing/types';

const db = new PrismaClient();
const TARGET = 10;
const EMAILS = ['customer@digitalheroes.test', 'admin@digitalheroes.test'];
const STATUSES = ['ORDER', 'ARTWORK', 'PRODUCTION', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'CANCELLED'] as const;
const PATH: Record<string, string[]> = {
  ORDER: ['ORDER'],
  ARTWORK: ['ORDER', 'ARTWORK'],
  PRODUCTION: ['ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION'],
  COMPLETED: ['ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED'],
  CANCELLED: ['ORDER', 'CANCELLED'],
};

async function main() {
  const vatRate = Number(process.env.VAT_RATE ?? '0.20') || 0.2;
  const products = await db.product.findMany({
    where: { active: true },
    include: {
      options: { include: { values: { orderBy: { sortOrder: 'asc' } } }, orderBy: { sortOrder: 'asc' } },
      volumeTiers: { orderBy: { minQty: 'asc' } },
    },
    orderBy: { slug: 'asc' },
  });
  if (products.length === 0) throw new Error('No products found - run `npm run db:seed` first.');

  // Next human id: max existing DH-YYYY-NNNNNN sequence + 1 (count() could collide).
  const existingIds = await db.order.findMany({ select: { humanId: true } });
  let seq = existingIds.reduce((m, o) => Math.max(m, Number(o.humanId.split('-')[2]) || 0), 0);

  for (const email of EMAILS) {
    const user = await db.user.findUnique({ where: { email } });
    if (!user) { console.log(`  ! ${email} not found - run db:seed first`); continue; }
    const have = await db.order.count({ where: { userId: user.id } });
    let made = 0;

    for (let i = have; i < TARGET; i++) {
      const p = products[(i + (email.startsWith('admin') ? 3 : 0)) % products.length];
      const pp: PricingProduct = {
        id: p.id, name: p.name, basePrice: p.basePrice, areaPricePerCm2: p.areaPricePerCm2, setupFee: p.setupFee,
        minQuantity: p.minQuantity, maxQuantity: p.maxQuantity,
        options: p.options.map((o) => ({
          id: o.id, kind: o.kind, label: o.label, required: o.required,
          values: o.values.map((v) => ({ id: v.id, label: v.label, surcharge: v.surcharge, multiplier: v.multiplier, widthMm: v.widthMm, heightMm: v.heightMm })),
        })),
        volumeTiers: p.volumeTiers.map((t) => ({ minQty: t.minQty, percentOff: t.percentOff })),
      };
      const selection: Record<string, string> = {};
      pp.options.forEach((o, oi) => { if (o.values.length) selection[o.id] = o.values[(i + oi) % o.values.length].id; });
      const span = Math.max(p.maxQuantity - p.minQuantity, 0);
      const quantity = Math.min(p.maxQuantity, p.minQuantity + Math.round((span * ((i * 37) % 100)) / 100 / 10) * 10);
      const r = computePrice({ product: pp, selection, quantity, vatRate });
      if (!r.ok) { console.log(`  ! skipped ${p.name}: ${r.message}`); continue; }

      const status = STATUSES[i % STATUSES.length];
      const daysAgo = 60 - i * 5 - (email.startsWith('admin') ? 2 : 0);
      const created = new Date(Date.now() - Math.max(daysAgo, 1) * 86_400_000);
      const humanId = `DH-${created.getUTCFullYear()}-${String(++seq).padStart(6, '0')}`;
      const steps = PATH[status];

      await db.order.create({
        data: {
          humanId, userId: user.id, status, currency: 'GBP',
          subtotal: r.subtotal, discount: r.discount, vat: r.vat, total: r.total,
          pricingBreakdown: JSON.parse(JSON.stringify({ product: p.name, ...r })),
          createdAt: created,
          items: {
            create: [{
              productId: p.id,
              config: { selection, selectedValues: r.selectedValues, quantity, areaCm2: r.areaCm2 ?? null },
              quantity, unitPrice: r.unitPrice, grossExVat: r.unitPrice * quantity, lineTotal: r.netExVat,
            }],
          },
          statusHistory: {
            create: steps.map((to, si) => ({
              from: si === 0 ? 'QUOTE' : steps[si - 1], to,
              note: si === 0 ? 'Demo order' : undefined,
              createdAt: new Date(created.getTime() + si * 86_400_000),
            })) as never,
          },
          // Paid unless cancelled before payment.
          payment: {
            create: {
              provider: 'mock', intentId: `mock_seed_${humanId}`, amount: r.total, currency: 'GBP',
              status: status === 'CANCELLED' ? 'CANCELLED' : 'SUCCEEDED',
              createdAt: created,
            },
          },
        },
      });
      made++;
    }
    console.log(`  ${email}: had ${have}, added ${made} -> ${have + made}`);
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
