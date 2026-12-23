import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <div className="label">404</div>
      <h1 className="mt-2 text-3xl font-bold">We couldn&apos;t find that page</h1>
      <p className="mt-2 text-muted">The link may be out of date, or the order or product no longer exists.</p>
      <Link href="/" className="btn-accent mt-6 inline-block">Back to home</Link>
    </div>
  );
}
