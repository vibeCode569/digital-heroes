import { ok, handler, fail } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { approveProof, ProofError } from '@/server/proofs/service';
import { notifyOrderEvent } from '@/server/notify';

// Customer approves a specific proof version (PRD §08). Backend-enforced gate.
export const POST = handler(async (_req: Request, ctx: { params: Promise<{ id: string; version: string }> }) => {
  const { id, version } = await ctx.params;
  const { session } = await requireOrderOwner(id);
  const v = Number(version);
  if (!Number.isInteger(v)) return fail(400, 'Invalid version.');
  try {
    await approveProof(id, v, session.sub);
    await notifyOrderEvent(id, 'proof.status', `Proof v${v} approved`, `approved-v${v}`);
    return ok({ approved: true, version: v });
  } catch (e) {
    if (e instanceof ProofError) return fail(e.status, e.message);
    throw e;
  }
});
