// Token helpers, then the auth routes against an in-memory stand-in database.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateToken, hashToken, isTokenValid } from '@/server/auth/tokens';
import { allowEmail, resetRateLimits } from '@/server/auth/rateLimit';

const h = vi.hoisted(() => {
  const state = { users: [] as any[], tokens: [] as any[], mail: [] as any[], deferred: [] as Promise<unknown>[], up: true };
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([k, v]: [string, any]) => (v?.gt ? row[k] > v.gt : row[k] === v));
  const find = (rows: any[], where: any) => rows.find((r) => matches(r, where));
  const db = {
    user: {
      findUnique: async ({ where }: any) => find(state.users, where) ?? null,
      update: async ({ where, data }: any) => Object.assign(find(state.users, where), data),
    },
    authToken: {
      create: async ({ data }: any) => void state.tokens.push({ id: `t${state.tokens.length}`, usedAt: null, ...data }),
      findUnique: async ({ where }: any) => {
        const t = find(state.tokens, where);
        return t ? { ...t, user: find(state.users, { id: t.userId }) } : null;
      },
      update: async ({ where, data }: any) => Object.assign(find(state.tokens, where), data),
      updateMany: async ({ where, data }: any) => {
        const rows = state.tokens.filter((t) => matches(t, where));
        rows.forEach((t) => Object.assign(t, data));
        return { count: rows.length };
      },
    },
    $transaction: async (arg: any) => (typeof arg === 'function' ? arg(db) : Promise.all(arg)),
  };
  return { state, db };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/server/notify', () => ({
  sendMail: async (to: string, subject: string, html: string) => (h.state.mail.push({ to, subject, html }), true),
  mailAvailable: async () => h.state.up,
}));
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (fn: () => Promise<unknown>) => void h.state.deferred.push(fn()),
}));
vi.mock('@/server/auth/jwt', () => ({ clearSessionCookie: vi.fn(), getSession: async () => null }));
vi.mock('@/server/auth/guard', () => ({ AuthError: class extends Error {} }));

import { POST as forgot } from '@/app/api/auth/forgot-password/route';
import { POST as resend } from '@/app/api/auth/resend-verification/route';
import { POST as reset } from '@/app/api/auth/reset-password/route';
import { POST as verify } from '@/app/api/auth/verify/route';

async function call(route: (r: Request) => Promise<Response>, body: object) {
  const res = await route(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }));
  await Promise.all(h.state.deferred);
  return { status: res.status, body: await res.json() };
}
const mailedToken = () => /token=([0-9a-f]{64})/.exec(h.state.mail.at(-1).html)![1];

beforeEach(() => {
  resetRateLimits();
  Object.assign(h.state, {
    users: [{ id: 'u1', email: 'a@b.test', active: true, emailVerified: false, passwordHash: 'old' }],
    tokens: [], mail: [], deferred: [], up: true,
  });
});

describe('token helpers', () => {
  it('generates 256-bit tokens and hashes them with SHA-256', () => {
    const raw = generateToken();
    expect(raw).toMatch(/^[0-9a-f]{64}$/);
    expect(raw).not.toBe(generateToken());
    expect(hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('is valid only while unexpired and unused', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    const later = new Date(now.getTime() + 1);
    expect(isTokenValid({ expiresAt: later, usedAt: null }, now)).toBe(true);
    expect(isTokenValid({ expiresAt: now, usedAt: null }, now)).toBe(false);
    expect(isTokenValid({ expiresAt: later, usedAt: now }, now)).toBe(false);
  });
});

describe('rate limit', () => {
  const from = (ip: string) => new Request('http://x', { headers: { 'x-real-ip': ip } });
  it('allows 3 per hour per address and per IP', () => {
    for (let i = 0; i < 3; i++) expect(allowEmail('a', from(`${i}`), 'x@y.test', 0)).toBe(true);
    expect(allowEmail('a', from('9'), 'X@y.test', 0)).toBe(false);
    for (let i = 0; i < 3; i++) expect(allowEmail('a', from('5'), `${i}@y.test`, 0)).toBe(true);
    expect(allowEmail('a', from('5'), 'new@y.test', 0)).toBe(false);
    expect(allowEmail('a', from('9'), 'x@y.test', 3_600_000)).toBe(true);
  });
});

describe('auth routes', () => {
  it.each([forgot, resend])('answers the same for known and unknown addresses', async (route) => {
    const known = await call(route, { email: 'a@b.test' });
    const unknown = await call(route, { email: 'nobody@b.test' });
    expect(unknown).toEqual(known);
    expect(known.status).toBe(200);
    expect(h.state.mail.map((m) => m.to)).toEqual(['a@b.test']);
    resetRateLimits();
    h.state.up = false;
    const down = await call(route, { email: 'nobody@b.test' });
    expect(down.status).toBe(502);
    expect(await call(route, { email: 'a@b.test' })).toEqual(down);
  });

  it('verifies once, stores only the hash, and tolerates a second click', async () => {
    await call(resend, { email: 'a@b.test' });
    const token = mailedToken();
    expect(h.state.tokens[0].tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(h.state.tokens)).not.toContain(token);
    expect((await call(verify, { token })).body.data.status).toBe('verified');
    expect((await call(verify, { token })).body.data.status).toBe('already-verified');
  });

  it('rejects expired and wrong-type tokens', async () => {
    await call(resend, { email: 'a@b.test' });
    const token = mailedToken();
    expect((await call(reset, { token, password: 'password123' })).status).toBe(400);
    h.state.tokens[0].expiresAt = new Date(0);
    expect((await call(verify, { token })).status).toBe(410);
    expect(h.state.users[0].emailVerified).toBe(false);
  });

  it('resets the password once and kills other reset links', async () => {
    await call(forgot, { email: 'a@b.test' });
    const first = mailedToken();
    await call(forgot, { email: 'a@b.test' });
    const second = mailedToken();
    expect((await call(reset, { token: second, password: 'password123' })).status).toBe(200);
    expect(h.state.users[0].passwordHash).not.toBe('old');
    expect((await call(reset, { token: second, password: 'password456' })).status).toBe(400);
    expect((await call(reset, { token: first, password: 'password456' })).status).toBe(400);
  });
});
