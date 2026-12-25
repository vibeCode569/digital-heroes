import Link from 'next/link';
import { getSession } from '@/server/auth/jwt';
import { LogoutButton } from './LogoutButton';

// Server component: reads session to show the right nav (visitor/customer/admin).
export async function SiteHeader() {
  const session = await getSession();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center" aria-label="Digital Heroes home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Digital Heroes — Turning ideas into visual experiences" className="h-10 w-auto mix-blend-multiply" />
        </Link>
        <nav className="hidden items-center gap-6 text-sm md:flex">
          <Link href="/#divisions" className="hover:text-accent">Products</Link>
          <Link href="/gallery" className="hover:text-accent">Gallery</Link>
          <Link href="/calculator" className="hover:text-accent">Instant price</Link>
          <Link href="/pricing" className="hover:text-accent">Plans</Link>
        </nav>
        <div className="flex items-center gap-2">
          {!session && (
            <>
              <Link href="/login" className="btn-ghost">Sign in</Link>
              <Link href="/register" className="btn-accent">Get started</Link>
            </>
          )}
          {session?.role === 'CUSTOMER' && (
            <Link href="/dashboard" className="btn-accent">Dashboard</Link>
          )}
          {session?.role === 'ADMIN' && (
            <>
              <Link href="/admin" className="btn-pine">Production console</Link>
              <Link href="/admin/users" className="btn-ghost">Admin · Users</Link>
            </>
          )}
          {session && <LogoutButton />}
        </div>
      </div>
      {/* Mobile nav: the desktop nav above is hidden below md, so mirror its links here. */}
      <nav className="flex items-center justify-center gap-5 border-t border-line/60 px-4 py-2 text-sm md:hidden">
        <Link href="/#divisions" className="hover:text-accent">Products</Link>
        <Link href="/gallery" className="hover:text-accent">Gallery</Link>
        <Link href="/calculator" className="hover:text-accent">Instant price</Link>
        <Link href="/pricing" className="hover:text-accent">Plans</Link>
      </nav>
    </header>
  );
}
