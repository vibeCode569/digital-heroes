// Maps a Product (with options/values/tiers) from the DB into the pure
// PricingProduct shape consumed by the engine. The single place where DB → engine
// translation happens, so the calculator, checkout and order backend all price
// through the identical path.

import { db } from '@/lib/db';
import type { PricingProduct } from './types';

export async function loadPricingProduct(productId: string): Promise<PricingProduct | null> {
  const p = await db.product.findUnique({
    where: { id: productId },
    include: {
      options: { include: { values: { orderBy: { sortOrder: 'asc' } } }, orderBy: { sortOrder: 'asc' } },
      volumeTiers: { orderBy: { minQty: 'asc' } },
    },
  });
  if (!p || !p.active) return null;

  return {
    id: p.id,
    name: p.name,
    basePrice: p.basePrice,
    areaPricePerCm2: p.areaPricePerCm2,
    setupFee: p.setupFee,
    minQuantity: p.minQuantity,
    maxQuantity: p.maxQuantity,
    options: p.options.map((o: Record<string, unknown> & { values: Record<string, unknown>[] }) => ({
      id: o.id as string,
      kind: o.kind as PricingProduct['options'][number]['kind'],
      label: o.label as string,
      required: o.required as boolean,
      values: o.values.map((v: Record<string, unknown>) => ({
        id: v.id as string,
        label: v.label as string,
        surcharge: v.surcharge as number,
        multiplier: v.multiplier as number,
        widthMm: v.widthMm as number | null,
        heightMm: v.heightMm as number | null,
      })),
    })),
    volumeTiers: p.volumeTiers.map((t: Record<string, unknown>) => ({
      minQty: t.minQty as number,
      percentOff: t.percentOff as number,
    })),
  };
}

export function vatRate(): number {
  const r = Number(process.env.VAT_RATE ?? '0.20');
  return Number.isFinite(r) ? r : 0.2;
}
