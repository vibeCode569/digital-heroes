import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { loadPricingProduct, vatRate } from '@/server/pricing/resolve';
import { computePrice } from '@/server/pricing/engine';
import { getSession } from '@/server/auth/jwt';
import { benefitsFor } from '@/server/tiers/benefits';
import { currentTier } from '@/server/tiers/service';

// Live calculator endpoint (PRD §05). The client sends only selections + qty;
// all money is computed server-side from server-held product data, so the
// frontend cannot manipulate authoritative pricing.
const schema = z.object({
  productId: z.string().min(1),
  selection: z.record(z.string(), z.string()),
  quantity: z.number().int().positive(),
});

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  const product = await loadPricingProduct(body.productId);
  if (!product) return fail(404, 'Product not found.');

  // Anonymous visitors get the public price.
  const session = await getSession();
  const tier = session ? await currentTier(session.sub) : 'PUBLIC';

  const result = computePrice({
    product,
    selection: body.selection,
    quantity: body.quantity,
    vatRate: vatRate(),
    tierDiscountPercent: benefitsFor(tier).priceDiscountPercent,
  });

  if (!result.ok) return fail(422, result.message, { code: result.code, field: result.field });
  return ok(result);
});
