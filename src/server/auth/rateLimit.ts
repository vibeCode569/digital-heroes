// Throttle for the routes that send email: 3 per hour per IP and per address.
// In memory, so each server instance counts separately and restarts reset it.
// Production upgrade: a shared store such as Redis.

const LIMIT = 3;
const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

// Relies on the hosting proxy (e.g. Vercel) setting these headers; without one
// a client can spoof them, which is why the per-address limit also applies.
function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

export function allowEmail(action: string, req: Request, email: string, now = Date.now()): boolean {
  if (hits.size > 10_000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  const keys = [`${action}:ip:${clientIp(req)}`, `${action}:email:${email.toLowerCase()}`];
  const recent = keys.map((k) => (hits.get(k) ?? []).filter((t) => now - t < WINDOW_MS));
  if (recent.some((times) => times.length >= LIMIT)) return false;
  keys.forEach((k, i) => hits.set(k, [...recent[i], now]));
  return true;
}

export function resetRateLimits(): void {
  hits.clear();
}
