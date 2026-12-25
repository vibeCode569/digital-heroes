import { after } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { ok, fail, handler } from '@/lib/api';
import { getSession } from '@/server/auth/jwt';
import { sendVerificationEmail } from '@/server/auth/emails';
import { allowEmail } from '@/server/auth/rateLimit';
import { mailAvailable } from '@/server/notify';

const schema = z.object({ email: z.string().email().optional() });

const TOO_MANY = 'Too many requests. Please try again in an hour.';
const SEND_FAILED = "We couldn't send the email. Please try again.";
const GENERIC = 'If that account needs verification, we have sent a new link.';

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json().catch(() => ({})));

  // Signed in and no address given: it's their own account, so report honestly.
  if (!body.email) {
    const session = await getSession();
    if (!session) return fail(400, 'Enter your email address.');
    const user = await db.user.findUnique({ where: { id: session.sub } });
    if (!user || !user.active) return fail(401, 'Authentication required.');
    if (user.emailVerified) return ok({ message: 'Your email is already verified.' });
    if (!allowEmail('verify', req, user.email)) return fail(429, TOO_MANY);
    if (!(await sendVerificationEmail(user.id, user.email))) return fail(502, SEND_FAILED);
    return ok({ message: 'Verification email sent. Check your inbox.' });
  }

  // By address: nothing below may depend on whether the account exists.
  const email = body.email.toLowerCase();
  if (!allowEmail('verify', req, email)) return fail(429, TOO_MANY);
  if (!(await mailAvailable())) return fail(502, SEND_FAILED);
  after(async () => {
    const user = await db.user.findUnique({ where: { email } });
    if (user?.active && !user.emailVerified) await sendVerificationEmail(user.id, user.email);
  });
  return ok({ message: GENERIC });
});
