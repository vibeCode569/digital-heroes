// Authorization guards used by every protected API route (PRD §C).
// Authorization is enforced on the BACKEND, not just the frontend router.
// Returns a typed result; routes translate denial into 401/403.

import { getSession, type SessionClaims, type SessionRole } from './jwt';
import { db } from '@/lib/db';
import { mailConfigured } from '@/server/notify';
import { effectiveTier, type CustomerTier } from '@/server/tiers/benefits';

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string, public code?: string) {
    super(message);
  }
}

async function loadSession() {
  const session = await getSession();
  if (!session) throw new AuthError(401, 'Authentication required.');
  // Deliberate trade-off: one extra indexed PK lookup per protected request so
  // that deactivating (or deleting) a user locks them out immediately, instead
  // of waiting for their 7-day JWT to expire. Role is also re-read from the DB,
  // so a demotion takes effect at once rather than trusting the token claim.
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: {
      active: true, role: true, emailVerified: true, tier: true,
      subscription: { select: { currentPeriodEnd: true } },
    },
  });
  if (!user || !user.active) throw new AuthError(401, 'This account is no longer active.');
  const claims: SessionClaims = {
    ...session,
    role: user.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
    tier: effectiveTier(user),
  };
  return { claims, emailVerified: user.emailVerified };
}

/** Require any authenticated user. Throws AuthError(401) if not signed in. */
export async function requireUser(): Promise<SessionClaims> {
  return (await loadSession()).claims;
}

/**
 * Whether this account is still locked until it clicks its emailed link. Admins
 * are exempt, and nobody is locked without SMTP, since no link could be sent.
 */
export function verificationPending(user: { role: string; emailVerified: boolean }): boolean {
  return mailConfigured() && user.role !== 'ADMIN' && !user.emailVerified;
}

/** Require a signed-in, verified user: the guard for every customer route. */
export async function requireVerifiedUser(): Promise<SessionClaims> {
  const { claims, emailVerified } = await loadSession();
  if (verificationPending({ role: claims.role, emailVerified })) {
    throw new AuthError(403, 'Please verify your email address to continue.', 'EMAIL_NOT_VERIFIED');
  }
  return claims;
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
  const session = await requireVerifiedUser();
  const order = await db.order.findUnique({ where: { id: orderId }, select: { userId: true } });
  if (!order) throw new AuthError(403, 'Order not found or access denied.');
  const isAdmin = session.role === 'ADMIN';
  if (!isAdmin && order.userId !== session.sub) {
    throw new AuthError(403, 'You do not have access to this order.');
  }
  return { session, isAdmin };
}
