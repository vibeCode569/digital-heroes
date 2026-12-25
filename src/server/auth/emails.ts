// Issues a token and emails its link. Both return false rather than throwing.
import type { AuthTokenType } from '@prisma/client';
import { db } from '@/lib/db';
import { sendMail } from '@/server/notify';
import { generateToken, hashToken, RESET_TTL_MS, VERIFY_TTL_MS } from './tokens';

// Built from configuration, never from the request's Host header, which an
// attacker could forge to have reset links point at their own site.
function appUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (url) return url.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') throw new Error('NEXT_PUBLIC_APP_URL is not set.');
  return 'http://localhost:3000';
}

async function sendLink(
  userId: string,
  email: string,
  type: AuthTokenType,
  ttlMs: number,
  path: string,
  subject: string,
  intro: string,
): Promise<boolean> {
  try {
    const base = appUrl();
    const raw = generateToken();
    await db.authToken.create({
      data: { userId, type, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + ttlMs) },
    });
    const link = `${base}${path}?token=${raw}`;
    return await sendMail(
      email,
      subject,
      `<p>${intro}</p><p><a href="${link}">${subject}</a></p><p>If you didn't ask for this, you can ignore this email.</p>`,
    );
  } catch (e) {
    console.error('[auth] could not send email:', e instanceof Error ? e.message : 'unknown error');
    return false;
  }
}

export function sendVerificationEmail(userId: string, email: string): Promise<boolean> {
  return sendLink(userId, email, 'VERIFY_EMAIL', VERIFY_TTL_MS, '/verify', 'Verify your email',
    'Confirm your Digital Heroes email address. This link works for 24 hours.');
}

export function sendPasswordResetEmail(userId: string, email: string): Promise<boolean> {
  return sendLink(userId, email, 'PASSWORD_RESET', RESET_TTL_MS, '/reset', 'Reset your password',
    'Choose a new Digital Heroes password. This link works for 1 hour.');
}
