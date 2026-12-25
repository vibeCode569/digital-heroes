import { handler, fail } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { storage } from '@/server/storage';

// Protected file download (PRD §M "protect file downloads with authorization").
// Production print files are admin-only. A customer may only fetch assets that
// belong to their own order (proof previews, invoices) — never production files.
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ key: string[] }> }) => {
  const session = await requireVerifiedUser();
  const { key: parts } = await ctx.params;
  const key = parts.join('/');

  const asset = await db.asset.findFirst({ where: { storageKey: key } });
  if (!asset) return fail(404, 'File not found.');

  // Production/print files: admin only.
  if (asset.kind === 'print') {
    if (session.role !== 'ADMIN') return fail(403, 'Production files are restricted.');
  } else {
    // Non-production assets: must belong to one of the user's orders (or admin).
    if (session.role !== 'ADMIN') {
      const owns = await db.order.findFirst({
        where: {
          userId: session.sub,
          OR: [
            { items: { some: { design: { assetId: asset.id } } } },
            { proofs: { some: {} } },
          ],
        },
        select: { id: true },
      });
      if (!owns) return fail(403, 'Access denied.');
    }
  }

  const bytes = await storage().get(key);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': asset.mimeType,
      'Content-Disposition': `inline; filename="${asset.filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
