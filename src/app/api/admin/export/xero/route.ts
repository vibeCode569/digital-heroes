import { ok, handler } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { toXeroInvoice } from '@/server/accounting/xero';

// Xero-ready export of paid orders (PRD §05/14). Returns the Xero invoice shape.
export const GET = handler(async () => {
  await requireAdmin();
  const orders = await db.order.findMany({
    where: { payment: { status: 'SUCCEEDED' } },
    orderBy: { createdAt: 'asc' },
    include: { user: true, items: { include: { product: true } }, invoice: true },
  });

  const invoices = orders.map((o, idx) => {
    const number = o.invoice?.number ?? `INV-${o.humanId}`;
    return toXeroInvoice(
      {
        humanId: o.humanId,
        currency: o.currency,
        subtotal: o.subtotal,
        discount: o.discount,
        vat: o.vat,
        total: o.total,
        createdAt: o.createdAt,
        customerName: o.user.name ?? '',
        customerEmail: o.user.email,
        lines: o.items.map((it: any) => ({
          description: it.product.name,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          grossExVat: it.grossExVat,
        })),
      },
      number,
    );
  });

  return ok({ Invoices: invoices });
});
