import { ok, handler } from '@/lib/api';
import { clearSessionCookie } from '@/server/auth/jwt';

export const POST = handler(async () => {
  await clearSessionCookie();
  return ok({ loggedOut: true });
});
