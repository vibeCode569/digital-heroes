// Proof versioning + approval (PRD §08). The rules enforced here:
//  - each revision is a new version (v1, v2, …) with an immutable snapshot
//  - only the CURRENT version can be approved; approving an outdated version is
//    rejected and never silently approves a newer one
//  - approval is backend-enforced; production files unlock ONLY after approval
//  - earlier versions are preserved; approval events are audited

import { db } from '@/lib/db';
import type { DesignDoc } from '@/server/production/spec';

export class ProofError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Create the next proof version for an order from a design, superseding prior. */
export async function createProofVersion(orderId: string, designId: string): Promise<{ id: string; version: number }> {
  const design = await db.design.findUnique({ where: { id: designId } });
  if (!design) throw new ProofError(404, 'Design not found.');

  return db.$transaction(async (tx: any) => {
    const last = await tx.proof.findFirst({
      where: { orderId },
      orderBy: { version: 'desc' },
    });
    const version = (last?.version ?? 0) + 1;

    // Supersede any current proof.
    await tx.proof.updateMany({
      where: { orderId, isCurrent: true },
      data: { isCurrent: false, status: 'SUPERSEDED' },
    });

    const proof = await tx.proof.create({
      data: {
        orderId,
        designId,
        version,
        status: 'PENDING_REVIEW',
        isCurrent: true,
        snapshot: {
          doc: design.doc as object,
          config: design.config as object,
          templateId: design.templateId,
        },
        events: { create: { type: 'CREATED' } },
      },
    });
    return { id: proof.id, version: proof.version };
  });
}

/** Approve a specific proof version. Must be the current, pending version. */
export async function approveProof(
  orderId: string,
  version: number,
  actorId: string,
): Promise<void> {
  await db.$transaction(async (tx: any) => {
    const proof = await tx.proof.findUnique({ where: { orderId_version: { orderId, version } } });
    if (!proof) throw new ProofError(404, 'Proof version not found.');
    if (!proof.isCurrent) {
      throw new ProofError(409, 'This proof has been superseded by a newer version. Review the latest proof.');
    }
    if (proof.status === 'APPROVED') return; // idempotent
    if (proof.status !== 'PENDING_REVIEW' && proof.status !== 'REVISION_REQUESTED') {
      throw new ProofError(409, `Cannot approve a proof in state ${proof.status}.`);
    }
    await tx.proof.update({ where: { id: proof.id }, data: { status: 'APPROVED' } });
    await tx.proofEvent.create({ data: { proofId: proof.id, type: 'APPROVED', actorId } });
  });
}

/** Request changes on the current proof (customer). */
export async function requestProofChanges(
  orderId: string,
  version: number,
  actorId: string,
  comment: string,
): Promise<void> {
  await db.$transaction(async (tx: any) => {
    const proof = await tx.proof.findUnique({ where: { orderId_version: { orderId, version } } });
    if (!proof) throw new ProofError(404, 'Proof version not found.');
    if (!proof.isCurrent) throw new ProofError(409, 'This proof has been superseded.');
    if (proof.status === 'APPROVED') throw new ProofError(409, 'This proof is already approved.');
    await tx.proof.update({ where: { id: proof.id }, data: { status: 'REVISION_REQUESTED' } });
    await tx.proofEvent.create({ data: { proofId: proof.id, type: 'REVISION_REQUESTED', actorId, comment } });
  });
}

/** The approval gate: production files unlock ONLY when the current proof is
 *  APPROVED. Returns the approved version, or null if not unlocked. */
export async function approvedProofVersion(orderId: string): Promise<number | null> {
  const proof = await db.proof.findFirst({
    where: { orderId, isCurrent: true, status: 'APPROVED' },
    select: { version: true },
  });
  return proof?.version ?? null;
}

export async function getApprovedDesignDoc(orderId: string): Promise<{ doc: DesignDoc; version: number } | null> {
  const proof = await db.proof.findFirst({
    where: { orderId, isCurrent: true, status: 'APPROVED' },
    orderBy: { version: 'desc' },
  });
  if (!proof) return null;
  const snap = proof.snapshot as unknown as { doc: DesignDoc };
  return { doc: snap.doc, version: proof.version };
}
