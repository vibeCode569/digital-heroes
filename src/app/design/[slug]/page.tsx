import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { Designer } from '@/components/designer/Designer';

export const dynamic = 'force-dynamic';

export default async function DesignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let template;
  try {
    template = await db.template.findUnique({
      where: { slug },
      include: { product: { select: { slug: true, name: true } } },
    });
  } catch { template = null; }
  if (!template) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="label">§ Web-to-print designer · {template.product.name}</p>
      <h1 className="mt-2 text-3xl font-bold">{template.name}</h1>
      <p className="mt-2 max-w-xl text-muted">Design inside the printable area. Your design is validated on save — nothing unprintable can be stored.</p>
      <div className="mt-8">
        <Designer
          templateId={template.id}
          templateName={template.name}
          productSlug={template.product.slug}
          spec={template.spec as any}
        />
      </div>
    </div>
  );
}
