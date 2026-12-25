import { z } from 'zod';
import { db } from '@/lib/db';
import { ok, fail, handler } from '@/lib/api';
import { hashPassword } from '@/server/auth/password';
import { clearSessionCookie } from '@/server/auth/jwt';
import { hashToken } from '@/server/auth/tokens';

const schema = z.object({
  token: z.string().min(1).max(200),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  const passwordHash = await hashPassword(body.password);
  const now = new Date();

  const done = await db.$transaction(async (tx: any) => {
    const record = await tx.authToken.findUnique({ where: { tokenHash: hashToken(body.token) } });
    if (!record || record.type !== 'PASSWORD_RESET') return false;
    // Claim atomically so two concurrent requests can't both use the token.
    const claimed = await tx.authToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) return false;
    // Receiving the link also proves ownership of the address.
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash, emailVerified: true } });
    await tx.authToken.updateMany({
      where: { userId: record.userId, type: 'PASSWORD_RESET', usedAt: null },
      data: { usedAt: now },
    });
    return true;
  });

  if (!done) return fail(400, 'This reset link is invalid or has expired. Request a new one.');
  await clearSessionCookie(); // sign this browser out; log in with the new password
  return ok({ reset: true });
});
