// Seed data (PRD §O test credentials; §04 six divisions). All pricing numbers
// are DEMO values clearly flagged in docs/PRD_DECISIONS_AND_ASSUMPTIONS.md (A1)
// and require business confirmation. Run: npm run db:seed
/* eslint-disable no-console */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();

async function main() {
  console.log('Seeding Digital Heroes…');

  // ---- Users (PRD §O: test customer + admin credentials) ----
  const adminPass = await bcrypt.hash('admin-password-123', 10);
  const custPass = await bcrypt.hash('customer-password-123', 10);
  await db.user.upsert({
    where: { email: 'admin@digitalheroes.test' },
    update: { emailVerified: true },
    create: { emailVerified: true, email: 'admin@digitalheroes.test', passwordHash: adminPass, role: 'ADMIN', name: 'Admin User' },
  });
  await db.user.upsert({
    where: { email: 'customer@digitalheroes.test' },
    update: { emailVerified: true },
    create: { emailVerified: true, email: 'customer@digitalheroes.test', passwordHash: custPass, role: 'CUSTOMER', name: 'Sam Customer', company: 'Trailhead Events' },
  });

  // ---- Divisions (the six, PRD §04) ----
  const divisions = [
    { slug: 'labels-stickers', name: 'Labels & Stickers', tagline: 'Die-cut, vinyl and paper labels.', dpi: 300, bleed: 3, sort: 1 },
    { slug: 'race-event-numbers', name: 'Race & Event Numbers', tagline: 'Bib numbers and variable-data runs.', dpi: 300, bleed: 3, sort: 2 },
    { slug: 'mtb-boards', name: 'MTB Boards', tagline: 'Durable large-format number boards.', dpi: 150, bleed: 5, sort: 3 },
    { slug: 'stamps', name: 'Stamps', tagline: 'Self-inking and custom rubber stamps.', dpi: 300, bleed: 3, sort: 4 },
    { slug: 'trophies', name: 'Trophies', tagline: 'Laser-etched awards and keepsakes.', dpi: 300, bleed: 0, sort: 5 },
    { slug: 'laser-cut-work', name: 'Laser-Cut Work', tagline: 'Cut-line driven signage and parts.', dpi: 300, bleed: 0, sort: 6 },
  ];

  const divisionIds: Record<string, string> = {};
  for (const d of divisions) {
    const row = await db.division.upsert({
      where: { slug: d.slug },
      update: { name: d.name, tagline: d.tagline, defaultDpi: d.dpi, bleedMm: d.bleed, sortOrder: d.sort },
      create: { slug: d.slug, name: d.name, tagline: d.tagline, defaultDpi: d.dpi, bleedMm: d.bleed, sortOrder: d.sort },
    });
    divisionIds[d.slug] = row.id;
  }

  // ---- A detailed sticker product with size (area) + material + volume tiers ----
  await seedProduct({
    divisionSlug: 'labels-stickers',
    slug: 'vinyl-stickers',
    name: 'Custom Vinyl Stickers',
    summary: 'Weatherproof die-cut vinyl stickers, priced by area.',
    basePrice: 20,
    areaPricePerCm2: 2,
    setupFee: 500,
    minQuantity: 10,
    maxQuantity: 10000,
    options: [
      { kind: 'SIZE', label: 'Size', values: [
        { label: '50×50mm', widthMm: 50, heightMm: 50 },
        { label: '75×75mm', widthMm: 75, heightMm: 75 },
        { label: '100×100mm', widthMm: 100, heightMm: 100 },
      ] },
      { kind: 'MATERIAL', label: 'Material', values: [
        { label: 'Paper', multiplier: 1 },
        { label: 'Vinyl', multiplier: 1.5 },
        { label: 'Holographic', multiplier: 2.2 },
      ] },
      { kind: 'FINISH', label: 'Finish', values: [
        { label: 'Matte', surcharge: 0 },
        { label: 'Gloss', surcharge: 3 },
      ] },
    ],
    tiers: [
      { minQty: 100, percentOff: 0.1 },
      { minQty: 250, percentOff: 0.15 },
      { minQty: 500, percentOff: 0.2 },
      { minQty: 1000, percentOff: 0.3 },
    ],
    template: {
      slug: 'sticker-square',
      name: 'Square sticker',
      spec: { widthMm: 50, heightMm: 50, printArea: { x: 3, y: 3, w: 44, h: 44 }, dpi: 300, bleedMm: 3, placeholders: [] },
    },
  });

  // ---- Race numbers: variable-data template with a {{number}} placeholder ----
  await seedProduct({
    divisionSlug: 'race-event-numbers',
    slug: 'race-bib-numbers',
    name: 'Race Bib Numbers',
    summary: 'Tyvek bib numbers with CSV variable-data runs.',
    basePrice: 35,
    areaPricePerCm2: 0,
    setupFee: 1500,
    minQuantity: 50,
    maxQuantity: 50000,
    options: [
      { kind: 'SIZE', label: 'Size', values: [
        { label: 'A5 (148×210mm)', widthMm: 148, heightMm: 210 },
        { label: 'A6 (105×148mm)', widthMm: 105, heightMm: 148 },
      ] },
      { kind: 'MATERIAL', label: 'Material', values: [
        { label: 'Tyvek (waterproof)', multiplier: 1 },
        { label: 'Coated paper', multiplier: 0.8 },
      ] },
    ],
    tiers: [
      { minQty: 100, percentOff: 0.1 },
      { minQty: 500, percentOff: 0.2 },
      { minQty: 2000, percentOff: 0.3 },
    ],
    template: {
      slug: 'bib-number',
      name: 'Bib number',
      spec: {
        widthMm: 148, heightMm: 210,
        printArea: { x: 8, y: 8, w: 132, h: 194 },
        dpi: 300, bleedMm: 3,
        placeholders: [
          { key: 'number', label: 'Number', rect: { x: 24, y: 70, w: 100, h: 70 }, fontMin: 40, fontMax: 160, align: 'center' },
          { key: 'name', label: 'Name', rect: { x: 14, y: 150, w: 120, h: 20 }, fontMin: 10, fontMax: 36, align: 'center' },
        ],
      },
    },
  });

  // ---- MTB board: large-format, area-priced ----
  await seedProduct({
    divisionSlug: 'mtb-boards',
    slug: 'enduro-number-board',
    name: 'Enduro Number Board',
    summary: 'Rigid large-format number board for MTB events.',
    basePrice: 300,
    areaPricePerCm2: 1.2,
    setupFee: 0,
    minQuantity: 1,
    maxQuantity: 2000,
    options: [
      { kind: 'SIZE', label: 'Size', values: [
        { label: '200×180mm', widthMm: 200, heightMm: 180 },
        { label: '250×220mm', widthMm: 250, heightMm: 220 },
      ] },
      { kind: 'MATERIAL', label: 'Material', values: [
        { label: 'Corrugated plastic', multiplier: 1 },
        { label: 'Rigid PVC', multiplier: 1.6 },
      ] },
      { kind: 'ORIENTATION', label: 'Orientation', values: [
        { label: 'Portrait' }, { label: 'Landscape' },
      ] },
    ],
    tiers: [{ minQty: 50, percentOff: 0.1 }, { minQty: 200, percentOff: 0.18 }],
    template: {
      slug: 'mtb-board',
      name: 'Number board',
      spec: { widthMm: 200, heightMm: 180, printArea: { x: 10, y: 10, w: 180, h: 160 }, dpi: 150, bleedMm: 5, placeholders: [{ key: 'number', label: 'Number', rect: { x: 40, y: 50, w: 120, h: 90 }, fontMin: 60, fontMax: 200, align: 'center' }] },
    },
  });

  // ---- Simpler products to round out the six divisions ----
  await seedProduct({ divisionSlug: 'stamps', slug: 'self-inking-stamp', name: 'Self-Inking Stamp', summary: 'Custom self-inking rubber stamp.', basePrice: 1200, areaPricePerCm2: 0, setupFee: 300, minQuantity: 1, maxQuantity: 500,
    options: [{ kind: 'SIZE', label: 'Size', values: [{ label: '38×14mm', widthMm: 38, heightMm: 14 }, { label: '47×18mm', widthMm: 47, heightMm: 18 }] }, { kind: 'OTHER', label: 'Ink colour', values: [{ label: 'Black' }, { label: 'Blue' }, { label: 'Red', surcharge: 100 }] }],
    tiers: [{ minQty: 10, percentOff: 0.1 }],
    template: { slug: 'stamp-plate', name: 'Stamp plate', spec: { widthMm: 38, heightMm: 14, printArea: { x: 1, y: 1, w: 36, h: 12 }, dpi: 300, bleedMm: 0, placeholders: [] } } });

  await seedProduct({ divisionSlug: 'trophies', slug: 'acrylic-award', name: 'Laser-Etched Acrylic Award', summary: 'Etched acrylic award with custom text.', basePrice: 2500, areaPricePerCm2: 0, setupFee: 0, minQuantity: 1, maxQuantity: 500,
    options: [{ kind: 'SIZE', label: 'Size', values: [{ label: '150mm', widthMm: 100, heightMm: 150 }, { label: '200mm', widthMm: 130, heightMm: 200 }] }],
    tiers: [{ minQty: 10, percentOff: 0.12 }, { minQty: 25, percentOff: 0.2 }],
    template: { slug: 'award-face', name: 'Award face', spec: { widthMm: 100, heightMm: 150, printArea: { x: 8, y: 8, w: 84, h: 134 }, dpi: 300, bleedMm: 0, placeholders: [] } } });

  await seedProduct({ divisionSlug: 'laser-cut-work', slug: 'plywood-sign', name: 'Laser-Cut Plywood Sign', summary: 'Cut-line driven plywood signage.', basePrice: 0, areaPricePerCm2: 0.8, setupFee: 500, minQuantity: 1, maxQuantity: 1000,
    options: [{ kind: 'SIZE', label: 'Size', values: [{ label: '200×100mm', widthMm: 200, heightMm: 100 }, { label: '300×150mm', widthMm: 300, heightMm: 150 }] }, { kind: 'MATERIAL', label: 'Material', values: [{ label: '3mm Birch ply', multiplier: 1 }, { label: '5mm Birch ply', multiplier: 1.3 }] }],
    tiers: [{ minQty: 20, percentOff: 0.15 }],
    template: { slug: 'sign-cut', name: 'Sign cut-line', spec: { widthMm: 200, heightMm: 100, printArea: { x: 5, y: 5, w: 190, h: 90 }, dpi: 300, bleedMm: 0, placeholders: [] } } });

  console.log('Seed complete.');
  console.log('  Admin:    admin@digitalheroes.test / admin-password-123');
  console.log('  Customer: customer@digitalheroes.test / customer-password-123');
}

interface SeedProductInput {
  divisionSlug: string; slug: string; name: string; summary: string;
  basePrice: number; areaPricePerCm2: number; setupFee: number; minQuantity: number; maxQuantity: number;
  options: { kind: string; label: string; values: { label: string; surcharge?: number; multiplier?: number; widthMm?: number; heightMm?: number }[] }[];
  tiers: { minQty: number; percentOff: number }[];
  template: { slug: string; name: string; spec: object };
}

async function seedProduct(p: SeedProductInput) {
  const division = await db.division.findUniqueOrThrow({ where: { slug: p.divisionSlug } });
  // Remove and recreate the product idempotently.
  const existing = await db.product.findUnique({ where: { slug: p.slug } });
  if (existing) {
    // Products already referenced by orders can't be deleted (OrderItem FK), and
    // must not be, since order history depends on them. Refresh the catalogue
    // fields in place and keep their existing options/tiers/templates.
    const used = await db.orderItem.count({ where: { productId: existing.id } });
    if (used > 0) {
      await db.product.update({
        where: { id: existing.id },
        data: {
          divisionId: division.id, name: p.name, summary: p.summary,
          basePrice: p.basePrice, areaPricePerCm2: p.areaPricePerCm2, setupFee: p.setupFee,
          minQuantity: p.minQuantity, maxQuantity: p.maxQuantity,
        },
      });
      console.log(`  ~ ${p.name} (kept: ${used} order item(s) reference it)`);
      return;
    }
    await db.product.delete({ where: { id: existing.id } });
  }

  const product = await db.product.create({
    data: {
      divisionId: division.id, slug: p.slug, name: p.name, summary: p.summary,
      basePrice: p.basePrice, areaPricePerCm2: p.areaPricePerCm2, setupFee: p.setupFee,
      minQuantity: p.minQuantity, maxQuantity: p.maxQuantity,
      volumeTiers: { create: p.tiers },
      options: {
        create: p.options.map((o, oi) => ({
          kind: o.kind as 'SIZE' | 'MATERIAL' | 'ORIENTATION' | 'FINISH' | 'OTHER',
          label: o.label,
          sortOrder: oi,
          values: { create: o.values.map((v, vi) => ({ label: v.label, surcharge: v.surcharge ?? 0, multiplier: v.multiplier ?? 1, widthMm: v.widthMm, heightMm: v.heightMm, sortOrder: vi })) },
        })),
      },
      templates: { create: { slug: p.template.slug, name: p.template.name, spec: p.template.spec } },
    },
  });
  console.log(`  + ${product.name}`);
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
