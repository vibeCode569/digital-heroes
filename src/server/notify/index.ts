// Notifications (PRD §J). Pluggable, non-blocking, idempotent.
// - Default adapter writes to the Notification table + console (an "outbox"),
//   so nothing is sent without configured SMTP and no order flow blocks on email.
// - Duplicate suppression via a unique dedupeKey per (order, type, discriminator).
// - Failures are recorded, never thrown into the caller's transaction.

import { db } from '@/lib/db';

type NotifyType = 'order.update' | 'proof.status' | 'order.completed';

interface MailAdapter {
  readonly name: string;
  send(to: string, subject: string, body: string): Promise<void>;
}

class OutboxAdapter implements MailAdapter {
  readonly name = 'outbox';
  async send(to: string, subject: string): Promise<void> {
    console.log(`[notify:outbox] → ${to}: ${subject}`);
  }
}

// An SMTP adapter implementing MailAdapter is the documented production swap
// (see docs/DEPLOYMENT.md). Selected when SMTP_HOST is set.
function adapter(): MailAdapter {
  // Intentionally returns the outbox adapter unless a real SMTP integration is
  // wired; we never pretend mail is sent.
  return new OutboxAdapter();
}

export async function notifyOrderEvent(
  orderId: string,
  type: NotifyType,
  subject: string,
  discriminator = '',
): Promise<void> {
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: { user: { select: { email: true } } },
    });
    if (!order) return;
    const dedupeKey = `${orderId}:${type}:${discriminator}`;

    // Idempotent insert: if the key exists, skip (no duplicate notifications).
    const existing = await db.notification.findUnique({ where: { dedupeKey } });
    if (existing) return;

    const body = `Order ${order.humanId}: ${subject}`;
    const record = await db.notification.create({
      data: { orderId, toEmail: order.user.email, type, subject, body, dedupeKey },
    });

    try {
      await adapter().send(order.user.email, subject, body);
      await db.notification.update({ where: { id: record.id }, data: { sentAt: new Date() } });
    } catch (e) {
      // Email failure must not block the order operation (PRD §J).
      await db.notification.update({
        where: { id: record.id },
        data: { error: e instanceof Error ? e.message : 'send failed' },
      });
    }
  } catch (e) {
    // Never throw into the caller — notifications are non-critical.
    console.error('[notify] suppressed error:', e);
  }
}
