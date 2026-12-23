import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { Configurator } from '@/components/Configurator';

export const dynamic = 'force-dynamic';

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let product;
  try {
    product = await db.product.findUnique({
      where: { slug },
      include: {
        division: true,
        options: { include: { values: { orderBy: { sortOrder: 'asc' } } }, orderBy: { sortOrder: 'asc' } },
        volumeTiers: { orderBy: { minQty: 'asc' } },
        templates: { select: { id: true, slug: true, name: true } },
      },
    });
  } catch {
    product = null;
  }
  if (!product || !product.active) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <nav className="label mb-4">
        <Link href="/" className="hover:text-accent">Home</Link> ·{' '}
        <Link href={`/products?division=${product.division.slug}`} className="hover:text-accent">{product.division.name}</Link>
      </nav>
      <h1 className="text-3xl font-bold">{product.name}</h1>
      {product.summary && <p className="mt-2 max-w-2xl text-muted">{product.summary}</p>}

      <div className="mt-8">
        <Configurator product={product as any} />
      </div>

      {product.templates.length > 0 && (
        <div className="mt-10 card p-5">
          <div className="label">Design templates</div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {product.templates.map((t: any) => (
              <li key={t.id}>
                <Link href={`/design/${t.slug}`} className="btn-ghost">{t.name} — open designer</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {product.description && (
        <div className="prose mt-10 max-w-2xl text-sm text-muted">{product.description}</div>
      )}
    </div>
  );
}
