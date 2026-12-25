import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { benefitsFor } from '@/server/tiers/benefits';
import { priceCart, createOrder, type CartLineInput } from '@/server/orders/service';
import { loadPricingProduct } from '@/server/pricing/resolve';

// One-click reorder (PRD §09/10). Reuses the previous order's saved config +
// approved design without a redesign. Pricing is recalculated (current prices).
// If a saved config is no longer valid for the product, we surface a clear
// recovery path instead of silently creating an incorrect order.
const schema = z.object({ orderId: z.string().min(1) });

export const POST = handler(async (req: Request) => {
  const session = await requireVerifiedUser();
  const body = schema.parse(await req.json());

  const prev = await db.order.findUnique({
    where: { id: body.orderId },
    include: { items: true },
  });
  if (!prev || prev.userId !== session.sub) return fail(403, 'Order not found or access denied.');

  // Rebuild cart lines from the saved config snapshot.
  const lines: CartLineInput[] = [];
  const problems: string[] = [];
  for (const item of prev.items) {
    const cfg = item.config as { selection?: Record<string, string> };
    const selection = cfg.selection ?? {};
    // Validate the product + selection still exist/are active.
    const product = await loadPricingProduct(item.productId);
    if (!product) {
      problems.push(`A product from your previous order is no longer available.`);
      continue;
    }
    // Validate each selected option value still exists.
    const valid = Object.entries(selection).every(([optId, valId]) =>
      product.options.some((o) => o.id === optId && o.values.some((v) => v.id === valId)),
    );
    if (!valid) {
      problems.push(`${product.name}: a saved option is no longer offered — please reconfigure.`);
      continue;
    }
    lines.push({ productId: item.productId, selection, quantity: item.quantity, designId: item.designId ?? undefined });
  }

  if (lines.length === 0) {
    return fail(409, 'This order cannot be reordered as-is.', { problems });
  }

  let cart;
  try {
    cart = await priceCart(lines, benefitsFor(session.tier).priceDiscountPercent);
  } catch (e) {
    return fail(422, e instanceof Error ? e.message : 'Could not price reorder.', { problems });
  }

  const newOrderId = await createOrder(session.sub, cart);
  const order = await db.order.findUniqueOrThrow({ where: { id: newOrderId } });

  return ok(
    { orderId: newOrderId, humanId: order.humanId, total: order.total, problems: problems.length ? problems : undefined },
    201,
  );
});
