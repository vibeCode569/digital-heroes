import Link from 'next/link';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ division?: string }> }) {
  const { division } = await searchParams;
  let products: any[] = [];
  let divisionName = 'All products';
  try {
    products = await db.product.findMany({
      where: { active: true, ...(division ? { division: { slug: division } } : {}) },
      include: { division: { select: { slug: true, name: true } } },
      orderBy: { name: 'asc' },
    });
    if (division && products[0]) divisionName = products[0].division.name;
  } catch {
    products = [];
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold">{divisionName}</h1>
      {products.length === 0 ? (
        <p className="mt-6 text-muted">No products found. Seed the database with <code className="font-mono">npm run db:seed</code>.</p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <Link key={p.id} href={`/products/${p.slug}`} className="tile">
              <div className="label">{p.division.name}</div>
              <h3 className="mt-1 text-lg font-semibold">{p.name}</h3>
              {p.summary && <p className="mt-1 text-sm text-muted line-clamp-2">{p.summary}</p>}
              <span className="mt-4 inline-block text-sm text-accent">Configure →</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
