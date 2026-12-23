import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/lib/db';

const schema = z
  .object({ role: z.enum(['CUSTOMER', 'ADMIN']).optional(), active: z.boolean().optional() })
  .refine((v) => v.role !== undefined || v.active !== undefined, { message: 'Nothing to update.' });

// Change a user's role and/or active flag. Authorization is server-enforced.
export const PATCH = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireAdmin();
  const { id } = await ctx.params;
  const body = schema.parse(await req.json());

  // Guard rail: an admin cannot lock themselves out (deactivate or demote self).
  if (id === session.sub && (body.active === false || body.role === 'CUSTOMER')) {
    return fail(409, 'You cannot deactivate or demote your own account.');
  }

  const existing = await db.user.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return fail(404, 'User not found.');

  const user = await db.user.update({
    where: { id },
    data: { ...(body.role !== undefined ? { role: body.role } : {}), ...(body.active !== undefined ? { active: body.active } : {}) },
    select: { id: true, email: true, name: true, company: true, role: true, active: true, createdAt: true },
  });
  return ok(user);
});
