// Authorization guards used by every protected API route (PRD §C).
// Authorization is enforced on the BACKEND, not just the frontend router.
// Returns a typed result; routes translate denial into 401/403.

import { getSession, type SessionClaims, type SessionRole } from './jwt';
import { db } from '@/lib/db';
import { mailConfigured } from '@/server/notify';
import { effectiveTier, type CustomerTier } from '@/server/tiers/benefits';

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

/** Require any authenticated user. Throws AuthError(401) if not signed in. */
export async function requireUser(): Promise<SessionClaims> {
  const session = await getSession();
  if (!session) throw new AuthError(401, 'Authentication required.');
  // Deliberate trade-off: one extra indexed PK lookup per protected request so
  // that deactivating (or deleting) a user locks them out immediately, instead
  // of waiting for their 7-day JWT to expire. Role is also re-read from the DB,
  // so a demotion takes effect at once rather than trusting the token claim.
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { active: true, role: true, tier: true, subscription: { select: { currentPeriodEnd: true } } },
  });
  if (!user || !user.active) throw new AuthError(401, 'This account is no longer active.');
  return { ...session, role: user.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER', tier: effectiveTier(user) };
}

/**
 * Require a signed-in user with a verified email (needed to place orders).
 * Not enforced without SMTP, since no verification link could be delivered.
 */
export async function requireVerifiedUser(): Promise<SessionClaims> {
  const session = await requireUser();
  if (!mailConfigured()) return session;
  const user = await db.user.findUnique({ where: { id: session.sub }, select: { emailVerified: true } });
  if (!user?.emailVerified) {
    throw new AuthError(403, 'Please verify your email before placing an order. You can resend the link from your dashboard.');
  }
  return session;
}

/** Require a specific role. Throws 401 if anonymous, 403 if wrong role. */
export async function requireRole(role: SessionRole): Promise<SessionClaims> {
  const session = await requireUser();
  if (session.role !== role) throw new AuthError(403, 'You do not have access to this resource.');
  return session;
}

/** Require a tier. Only for extra benefits, never for ordering itself. */
export async function requireTier(tier: CustomerTier): Promise<SessionClaims> {
  const session = await requireUser();
  if (tier === 'SUBSCRIBED' && session.tier !== 'SUBSCRIBED') {
    throw new AuthError(403, 'This benefit is for subscribers.');
  }
  return session;
}

/** Require admin. */
export async function requireAdmin(): Promise<SessionClaims> {
  return requireRole('ADMIN');
}

/**
 * Assert the given order belongs to the current customer (or caller is admin).
 * Prevents customers from accessing other customers' data (PRD §C).
 */
export async function requireOrderOwner(orderId: string): Promise<{ session: SessionClaims; isAdmin: boolean }> {
  const session = await requireUser();
  const order = await db.order.findUnique({ where: { id: orderId }, select: { userId: true } });
  if (!order) throw new AuthError(403, 'Order not found or access denied.');
  const isAdmin = session.role === 'ADMIN';
  if (!isAdmin && order.userId !== session.sub) {
    throw new AuthError(403, 'You do not have access to this order.');
  }
  return { session, isAdmin };
}
