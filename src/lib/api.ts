// Shared API helpers: consistent JSON envelopes + error translation.
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AuthError } from '@/server/auth/guard';

export function ok<T>(data: T, init?: number): NextResponse {
  return NextResponse.json({ ok: true, data }, { status: init ?? 200 });
}

export function fail(status: number, message: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

/** Wrap a route handler to translate thrown errors into clean responses. */
export function handler<A extends unknown[]>(
  fn: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof AuthError) return fail(e.status, e.message, e.code ? { code: e.code } : undefined);
      if (e instanceof ZodError) {
        return fail(400, 'Validation failed', { issues: e.flatten() });
      }
      console.error('[api] unhandled error:', e);
      const msg = e instanceof Error ? e.message : 'Internal server error';
      return fail(500, process.env.NODE_ENV === 'production' ? 'Internal server error' : msg);
    }
  };
}
