import { after } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { ok, fail, handler } from '@/lib/api';
import { sendPasswordResetEmail } from '@/server/auth/emails';
import { allowEmail } from '@/server/auth/rateLimit';
import { mailAvailable } from '@/server/notify';

const schema = z.object({ email: z.string().email() });

// Same response, at the same speed, whether or not the account exists: the mail
// server is checked for every request and the lookup runs after the response.
export const POST = handler(async (req: Request) => {
  const email = schema.parse(await req.json()).email.toLowerCase();
  if (!allowEmail('reset', req, email)) return fail(429, 'Too many requests. Please try again in an hour.');
  if (!(await mailAvailable())) return fail(502, "We couldn't send the email. Please try again.");

  after(async () => {
    const user = await db.user.findUnique({ where: { email } });
    if (user?.active) await sendPasswordResetEmail(user.id, user.email);
  });
  return ok({ message: 'If an account exists for that address, we have sent a reset link.' });
});
