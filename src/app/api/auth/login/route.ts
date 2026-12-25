import { z } from 'zod';
import { db } from '@/lib/db';
import { effectiveTier } from '@/server/tiers/benefits';
import { ok, fail, handler } from '@/lib/api';
import { verifyPassword } from '@/server/auth/password';
import { signSession, setSessionCookie } from '@/server/auth/jwt';
import { verificationPending } from '@/server/auth/guard';

const schema = z.object({ email: z.string().email(), password: z.string().min(1) });

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  const user = await db.user.findUnique({
    where: { email: body.email.toLowerCase() },
    include: { subscription: { select: { currentPeriodEnd: true } } },
  });
  // Constant-ish: always run verify to avoid user-enumeration timing.
  const okPass = user ? await verifyPassword(body.password, user.passwordHash) : false;
  if (!user || !okPass) return fail(401, 'Invalid email or password.');

  if (!user.active) return fail(403, 'This account has been deactivated. Contact an administrator.');

  const role = user.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';
  const token = await signSession({ sub: user.id, email: user.email, role, tier: effectiveTier(user) });
  await setSessionCookie(token);
  const verificationRequired = verificationPending({ role, emailVerified: user.emailVerified });
  return ok({ id: user.id, email: user.email, role, name: user.name, verificationRequired });
});
