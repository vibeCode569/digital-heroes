// Notifications (PRD §J). Pluggable, non-blocking, idempotent.
// - Default adapter writes to the Notification table + console (an "outbox"),
//   so nothing is sent without configured SMTP and no order flow blocks on email.
// - Duplicate suppression via a unique dedupeKey per (order, type, discriminator).
// - Failures are recorded, never thrown into the caller's transaction.

import { db } from '@/lib/db';
import nodemailer, { type Transporter } from 'nodemailer';

type NotifyType = 'order.update' | 'proof.status' | 'order.completed';

interface MailAdapter {
  readonly name: string;
  send(to: string, subject: string, body: string, html?: string): Promise<void>;
  /** Throws if the mail server can't be reached or rejects our login. */
  check(): Promise<void>;
}

class OutboxAdapter implements MailAdapter {
  readonly name = 'outbox';
  // Logs recipient and subject only: bodies can carry secret links.
  async send(to: string, subject: string): Promise<void> {
    console.log(`[notify:outbox] → ${to}: ${subject}`);
  }
  async check(): Promise<void> {}
}

class SmtpAdapter implements MailAdapter {
  readonly name = 'smtp';
  private transport: Transporter;
  private from: string;
  constructor(host: string) {
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    this.from = process.env.MAIL_FROM || user || 'no-reply@localhost';
    this.transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      // Never send credentials over an unencrypted connection.
      requireTLS: Boolean(user) && port !== 465,
      auth: user ? { user, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  async send(to: string, subject: string, body: string, html?: string): Promise<void> {
    await this.transport.sendMail({ from: this.from, to, subject, text: body || undefined, html });
  }
  async check(): Promise<void> {
    await this.transport.verify();
  }
}

/** True when real email can be delivered (SMTP_HOST is set). */
export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST);
}

function adapter(): MailAdapter {
  const host = process.env.SMTP_HOST;
  return host ? new SmtpAdapter(host) : new OutboxAdapter();
}

// Error codes only: never log the transport config or message body.
function reason(e: unknown): string {
  return (e as { code?: string }).code ?? 'send failed';
}

/** Send a transactional email. Returns false on failure; never throws. */
export async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  try {
    await adapter().send(to, subject, '', html);
    return true;
  } catch (e) {
    console.error(`[notify] email failed (${reason(e)}): ${subject}`);
    return false;
  }
}

/** Whether the mail server is reachable, independent of any recipient. */
export async function mailAvailable(): Promise<boolean> {
  try {
    await adapter().check();
    return true;
  } catch (e) {
    console.error(`[notify] mail server unavailable (${reason(e)})`);
    return false;
  }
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
