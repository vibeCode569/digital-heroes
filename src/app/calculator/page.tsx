import Link from 'next/link';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function CalculatorPage() {
  let products: any[] = [];
  try {
    products = await db.product.findMany({
      where: { active: true },
      include: { division: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
  } catch { products = []; }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <p className="label">§ Instant price calculator</p>
      <h1 className="mt-3 text-3xl font-bold">Price any product in seconds</h1>
      <p className="mt-2 text-muted">Pick a product to configure size, material and quantity and see a live, VAT-inclusive price.</p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {products.map((p) => (
          <Link key={p.id} href={`/products/${p.slug}`} className="tile flex items-center justify-between">
            <span><span className="label block">{p.division.name}</span><span className="font-semibold">{p.name}</span></span>
            <span className="text-accent">Price it →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
