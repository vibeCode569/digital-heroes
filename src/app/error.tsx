'use client';

// Route-level error boundary: shows a recoverable message instead of a blank page.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-muted">An unexpected error occurred. You can try again, and if it keeps happening please contact support.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-muted">Reference: {error.digest}</p>}
      <button onClick={reset} className="btn-accent mt-6">Try again</button>
    </div>
  );
}
