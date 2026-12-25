// Order service (PRD §05/08/09, §3 data integrity).
// - Generates a human-readable, filename-safe order id.
// - Recomputes pricing server-side from server-held product data (never trusts
//   the client) and persists an immutable pricing + config snapshot.
// - Owns the order status state machine with enforced valid transitions.

import { db } from '@/lib/db';
import type { Prisma, OrderStatus } from '@prisma/client';
import { loadPricingProduct, vatRate } from '@/server/pricing/resolve';
import { computePrice } from '@/server/pricing/engine';
import { canTransition } from './stateMachine';

export { canTransition } from './stateMachine';

export interface CartLineInput {
  productId: string;
  selection: Record<string, string>;
  quantity: number;
  designId?: string;
}

export interface PricedLine {
  productId: string;
  productName: string;
  config: Prisma.JsonValue;
  quantity: number;
  unitPrice: number;
  grossExVat: number;
  lineTotal: number;
  designId?: string;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
  currency: string;
  breakdown: Prisma.JsonValue;
}

/** Price a whole cart server-side. Throws on any invalid line. */
export async function priceCart(lines: CartLineInput[], tierDiscountPercent = 0): Promise<PricedCart> {
  if (lines.length === 0) throw new Error('Cart is empty.');
  const vr = vatRate();
  const priced: PricedLine[] = [];
  let subtotal = 0;
  let discount = 0;
  let vat = 0;
  let total = 0;
  const breakdown: unknown[] = [];

  for (const line of lines) {
    const product = await loadPricingProduct(line.productId);
    if (!product) throw new Error(`Product ${line.productId} not available.`);
    const r = computePrice({ product, selection: line.selection, quantity: line.quantity, vatRate: vr, tierDiscountPercent });
    if (!r.ok) throw new Error(`${product.name}: ${r.message}`);

    priced.push({
      productId: product.id,
      productName: product.name,
      config: {
        selection: line.selection,
        selectedValues: r.selectedValues,
        quantity: line.quantity,
        areaCm2: r.areaCm2 ?? null,
      } as Prisma.JsonValue,
      quantity: line.quantity,
      unitPrice: r.unitPrice,
      grossExVat: r.unitPrice * line.quantity, // before discount, excl. setup fee
      lineTotal: r.netExVat, // ex-VAT net of discount for this line
      designId: line.designId,
    });

    subtotal += r.subtotal;
    discount += r.discount;
    vat += r.vat;
    total += r.total;
    breakdown.push({ product: product.name, ...r });
  }

  return {
    lines: priced,
    subtotal,
    discount,
    vat,
    total,
    currency: 'GBP',
    breakdown: breakdown as Prisma.JsonValue,
  };
}

/** Generate a human order id like DH-2026-000042. */
export async function nextHumanId(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const count = await db.order.count();
  const seq = String(count + 1).padStart(6, '0');
  return `DH-${year}-${seq}`;
}

/** Create an order from a priced cart. Status starts at ORDER (quote accepted). */
export async function createOrder(userId: string, cart: PricedCart): Promise<string> {
  const humanId = await nextHumanId();
  const order = (await db.$transaction(async (tx: any) => {
    const created = await tx.order.create({
      data: {
        humanId,
        userId,
        status: 'ORDER',
        currency: cart.currency,
        subtotal: cart.subtotal,
        discount: cart.discount,
        vat: cart.vat,
        total: cart.total,
        pricingBreakdown: cart.breakdown,
        items: {
          create: cart.lines.map((l) => ({
            productId: l.productId,
            config: l.config,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            grossExVat: l.grossExVat,
            lineTotal: l.lineTotal,
            designId: l.designId,
          })),
        },
        statusHistory: { create: { from: 'QUOTE', to: 'ORDER', note: 'Order created' } },
      },
    });
    return created;
  })) as { id: string };
  return order.id;
}

// ─────────────────────────── State machine (PRD §11) ────────────────────────
// canTransition is re-exported above from the pure stateMachine module.

export async function advanceOrder(
  orderId: string,
  to: OrderStatus,
  actorId?: string,
  note?: string,
): Promise<void> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order) throw new Error('Order not found.');
  if (!canTransition(order.status, to)) {
    throw new Error(`Invalid transition ${order.status} → ${to}.`);
  }
  await db.$transaction([
    db.order.update({ where: { id: orderId }, data: { status: to } }),
    db.orderStatusEvent.create({ data: { orderId, from: order.status, to, actorId, note } }),
  ]);
}
