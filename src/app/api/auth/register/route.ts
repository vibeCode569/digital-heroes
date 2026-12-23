import { z } from 'zod';
import { db } from '@/lib/db';
import { ok, fail, handler } from '@/lib/api';
import { hashPassword } from '@/server/auth/password';
import { signSession, setSessionCookie } from '@/server/auth/jwt';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  name: z.string().min(1).optional(),
  company: z.string().optional(),
  phone: z.string().optional(),
});

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  const existing = await db.user.findUnique({ where: { email: body.email.toLowerCase() } });
  if (existing) return fail(409, 'An account with this email already exists.');

  const user = await db.user.create({
    data: {
      email: body.email.toLowerCase(),
      passwordHash: await hashPassword(body.password),
      name: body.name,
      company: body.company,
      phone: body.phone,
      role: 'CUSTOMER',
    },
  });

  const token = await signSession({ sub: user.id, email: user.email, role: 'CUSTOMER' });
  await setSessionCookie(token);
  return ok({ id: user.id, email: user.email, role: user.role, name: user.name }, 201);
});
