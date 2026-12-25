import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { benefitsFor, canSaveAnotherDesign } from '@/server/tiers/benefits';
import { validateDesign } from '@/server/production/printArea';
import type { TemplateSpec, DesignDoc } from '@/server/production/spec';

const rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const element = z.discriminatedUnion('type', [
  z.object({
    id: z.string(), type: z.literal('text'), text: z.string(), rect,
    fontSize: z.number().positive(), fontFamily: z.string(), color: z.string(),
    align: z.enum(['left', 'center', 'right']), rotation: z.number(),
  }),
  z.object({
    id: z.string(), type: z.literal('image'), assetId: z.string(), rect, rotation: z.number(),
  }),
]);

const schema = z.object({
  name: z.string().min(1),
  templateId: z.string().min(1),
  doc: z.object({ templateId: z.string(), elements: z.array(element), background: z.string().optional() }),
  config: z.record(z.string(), z.unknown()).optional(),
});

// Save an editor design (PRD §06). The server re-validates print-area
// constraints — the client cannot bypass them.
export const POST = handler(async (req: Request) => {
  const session = await requireVerifiedUser();
  const body = schema.parse(await req.json());

  const template = await db.template.findUnique({ where: { id: body.templateId } });
  if (!template) return fail(404, 'Template not found.');

  const spec = template.spec as unknown as TemplateSpec;
  const result = validateDesign(body.doc as DesignDoc, spec);
  if (!result.valid) {
    return fail(422, 'Artwork is outside the printable area.', { violations: result.violations });
  }

  // The limit covers unused drafts only, so designs tied to orders or proofs
  // never stop anyone designing for a new one. Drafts can be deleted.
  if (session.role !== 'ADMIN') {
    const drafts = await db.design.count({
      where: { userId: session.sub, orderItems: { none: {} }, proofs: { none: {} } },
    });
    if (!canSaveAnotherDesign(drafts, session.tier)) {
      const limit = benefitsFor(session.tier).maxSavedDesigns;
      return fail(403, `You have reached your limit of ${limit} saved designs. Delete one from your dashboard${
        session.tier === 'PUBLIC' ? ' or upgrade your plan' : ''
      }.`);
    }
  }

  const design = await db.design.create({
    data: {
      userId: session.sub,
      templateId: body.templateId,
      name: body.name,
      source: 'EDITOR',
      doc: body.doc,
      config: (body.config ?? {}) as object,
    },
  });
  return ok({ id: design.id }, 201);
});

// List the current user's saved designs (PRD §09/10 saved design library).
export const GET = handler(async () => {
  const session = await requireVerifiedUser();
  const designs = await db.design.findMany({
    where: { userId: session.sub },
    orderBy: { updatedAt: 'desc' },
    include: { template: { select: { name: true, productId: true } } },
  });
  return ok(designs);
});
