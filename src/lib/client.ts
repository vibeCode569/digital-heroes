'use client';
// Tiny client-side fetch helper for the JSON API envelope used by all routes.

export interface ApiOk<T> { ok: true; data: T }
export interface ApiErr { ok: false; error: string; [k: string]: unknown }

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const json = (await res.json()) as ApiOk<T> | ApiErr;
  if (!json.ok) throw new Error((json as ApiErr).error || 'Request failed');
  return (json as ApiOk<T>).data;
}

export { money } from './format';
