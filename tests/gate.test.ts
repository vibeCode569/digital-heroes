// The strict verification gate, through real routes and the real guard.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ user: { active: true, role: 'CUSTOMER', emailVerified: false }, smtp: true }));
vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: async () => ({ ...h.user, tier: 'PUBLIC', subscription: null }) },
    order: { findMany: async () => [], findUnique: async () => ({ userId: 'u1' }) },
  },
}));
vi.mock('@/server/notify', () => ({ mailConfigured: () => h.smtp }));
vi.mock('@/server/auth/jwt', () => ({ getSession: async () => ({ sub: 'u1', email: 'a@b.test', role: 'CUSTOMER' }) }));

import { GET as orders } from '@/app/api/orders/route';
import { requireOrderOwner } from '@/server/auth/guard';

beforeEach(() => {
  h.user = { active: true, role: 'CUSTOMER', emailVerified: false };
  h.smtp = true;
});

describe('verification gate', () => {
  it('returns 403 EMAIL_NOT_VERIFIED until verified, then 200', async () => {
    const blocked = await orders();
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe('EMAIL_NOT_VERIFIED');
    await expect(requireOrderOwner('o1')).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });

    h.user.emailVerified = true;
    expect((await orders()).status).toBe(200);
    await expect(requireOrderOwner('o1')).resolves.toMatchObject({ isAdmin: false });
  });

  it('does not lock admins, or anyone when SMTP is not configured', async () => {
    h.user.role = 'ADMIN';
    expect((await orders()).status).toBe(200);
    h.user.role = 'CUSTOMER';
    h.smtp = false;
    expect((await orders()).status).toBe(200);
  });
});
