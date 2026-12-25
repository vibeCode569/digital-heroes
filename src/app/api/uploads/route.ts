import { ok, fail, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { storage } from '@/server/storage';
import { validateUpload } from '@/server/uploads/validate';
import crypto from 'node:crypto';

// Artwork / logo upload (PRD §06). Multipart. Validates by magic bytes, stores
// securely, records the asset. .ai is accepted but flagged for manual check.
export const POST = handler(async (req: Request) => {
  const session = await requireVerifiedUser();
  const form = await req.formData();
  const file = form.get('file');
  const kind = (form.get('kind') as string) || 'upload';
  if (!(file instanceof File)) return fail(400, 'No file provided.');

  const bytes = Buffer.from(await file.arrayBuffer());
  const v = validateUpload(file.name, bytes);
  if (!v.ok) return fail(422, v.error ?? 'Invalid file.');

  const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
  const key = `uploads/${session.sub}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]+/g, '-')}`;
  await storage().put(key, bytes, file.type || 'application/octet-stream');

  const asset = await db.asset.create({
    data: {
      kind,
      filename: file.name,
      storageKey: key,
      mimeType: file.type || `application/${v.format}`,
      byteSize: bytes.length,
      checksum,
      requiresManualCheck: v.requiresManualCheck,
      meta: { format: v.format },
    },
  });

  return ok(
    { assetId: asset.id, format: v.format, requiresManualCheck: v.requiresManualCheck },
    201,
  );
});
