// JWT auth (PRD §C, §M "secure authentication, JWT or session-based").
// Tokens are signed with HS256 and carried in an HTTP-only, SameSite=Lax,
// Secure (in prod) cookie. Role is a claim; authorization is enforced
// server-side on every protected route via requireRole/requireUser.

import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { CustomerTier } from '@/server/tiers/benefits';

export type SessionRole = 'CUSTOMER' | 'ADMIN';

export interface SessionClaims {
  sub: string; // user id
  email: string;
  role: SessionRole;
  // A snapshot from sign-in. Anything that matters re-reads it from the database.
  tier: CustomerTier;
}

const COOKIE = 'dh_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function secret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error('JWT_SECRET is not set or too short (min 16 chars).');
  }
  return new TextEncoder().encode(s);
}

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ email: claims.email, role: claims.role, tier: claims.tier })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer(process.env.JWT_ISSUER ?? 'digital-heroes')
    .setExpirationTime('7d')
    .sign(secret());
}

export async function verifySession(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: process.env.JWT_ISSUER ?? 'digital-heroes',
    });
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      sub: payload.sub,
      email: String(payload.email),
      role: payload.role as SessionRole,
      tier: payload.tier === 'SUBSCRIBED' ? 'SUBSCRIBED' : 'PUBLIC',
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
}

export async function getSession(): Promise<SessionClaims | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  return verifySession(token);
}

export const SESSION_COOKIE = COOKIE;
