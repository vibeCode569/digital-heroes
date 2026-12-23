import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySession } from '@/server/auth/jwt';

export async function middleware(req: NextRequest) {
  const token = req.cookies.get('dh_session')?.value;
  const session = token ? await verifySession(token) : null;
  const path = req.nextUrl.pathname;

  if (path.startsWith('/admin')) {
    if (!session) return NextResponse.redirect(new URL('/login', req.url));
    if (session.role !== 'ADMIN') return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  if (path.startsWith('/dashboard') || path.startsWith('/checkout')) {
    if (!session) return NextResponse.redirect(new URL('/login', req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/dashboard/:path*', '/checkout/:path*'],
};
