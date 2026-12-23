import Link from 'next/link';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Division tile accent swatches (visual only).
const SWATCH: Record<string, string> = {
  'labels-stickers': 'bg-accent',
  'race-event-numbers': 'bg-pine',
  'mtb-boards': 'bg-ink',
  stamps: 'bg-accent-600',
  trophies: 'bg-pine',
  'laser-cut-work': 'bg-ink',
};

export default async function HomePage() {
  let divisions: { id: string; slug: string; name: string; tagline: string | null; products: { id: string }[] }[] = [];
  try {
    divisions = await db.division.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
      include: { products: { where: { active: true }, select: { id: true } } },
    });
  } catch {
    divisions = [];
  }

  return (
    <>
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-16 md:pt-24">
        <p className="label">§ Web-to-print · six divisions · one platform</p>
        <h1 className="mt-4 max-w-3xl text-5xl font-bold leading-[1.05] md:text-6xl">
          Print work that goes <span className="text-accent">from screen to press</span> the moment you order.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          Configure a product, get an instant price, design in-browser or upload your artwork, approve a proof — and
          we run it straight to production. No quote forms. No waiting.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="#divisions" className="btn-accent">Browse products</Link>
          <Link href="/calculator" className="btn-ghost">Try the instant calculator</Link>
        </div>
        <div className="mt-10 flex gap-8">
          <Stat n="6" label="Product divisions" />
          <Stat n="300dpi" label="Print-ready output" />
          <Stat n="1-click" label="Reorder saved jobs" />
        </div>
      </section>

      {/* Division hub — equal-weight tiles (PRD §04/§12) */}
      <section id="divisions" className="mx-auto max-w-6xl px-4 py-12">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-bold">The six divisions</h2>
          <Link href="/products" className="text-sm text-accent hover:underline">All products →</Link>
        </div>
        {divisions.length === 0 ? (
          <div className="card mt-6 p-8 text-center text-muted">
            Catalogue is empty. Run <code className="rounded bg-paper px-1.5 py-0.5 font-mono text-sm">npm run db:seed</code> to load the six divisions and demo products.
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {divisions.map((d) => (
              <Link key={d.id} href={`/products?division=${d.slug}`} className="tile group">
                <div className={`mb-4 h-10 w-10 rounded-lg ${SWATCH[d.slug] ?? 'bg-accent'}`} />
                <h3 className="text-lg font-semibold group-hover:text-accent">{d.name}</h3>
                {d.tagline && <p className="mt-1 text-sm text-muted">{d.tagline}</p>}
                <p className="mt-4 text-xs text-muted">{d.products.length} product{d.products.length === 1 ? '' : 's'}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Value row */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 md:grid-cols-3">
          <Feature title="Instant pricing" body="Per-unit price by size, material and quantity, with automatic volume discounts and VAT-inclusive totals — updated live." />
          <Feature title="Design inside the lines" body="Edit text, fonts, colours and logos in-browser, locked to the printable area, with a real-time proof preview." />
          <Feature title="Real production output" body="Approved proofs unlock high-resolution, print-ready PDF and PNG files — generated on the server, per order." />
        </div>
      </section>
    </>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <div className="font-display text-3xl font-bold">{n}</div>
      <div className="label mt-1">{label}</div>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-muted">{body}</p>
    </div>
  );
}
