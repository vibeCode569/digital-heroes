import { z } from 'zod';
import { db } from '@/lib/db';
import { ok, fail, handler } from '@/lib/api';
import { hashToken, isTokenValid } from '@/server/auth/tokens';

const schema = z.object({ token: z.string().min(1).max(200) });

export const POST = handler(async (req: Request) => {
  const { token } = schema.parse(await req.json());
  const record = await db.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { emailVerified: true } } },
  });
  if (!record || record.type !== 'VERIFY_EMAIL') return fail(400, 'This verification link is invalid.');
  if (record.user.emailVerified) return ok({ status: 'already-verified' });
  if (!isTokenValid(record)) return fail(410, 'This verification link has expired.');

  await db.$transaction([
    db.authToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    db.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
  ]);
  return ok({ status: 'verified' });
});
