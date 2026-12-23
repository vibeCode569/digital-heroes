// Production generation orchestrator (PRD §07/08/11).
// Ties together the approval gate, the renderer, the naming convention, the CSV
// engine and the storage driver. This is the ONLY path that produces print
// files, and it refuses to run unless the current proof is approved.
//
// Idempotency: a ProductionJob carries an idempotencyKey = `${orderId}:v${ver}`.
// Re-requesting generation for the same approved version returns the existing
// job instead of producing duplicate output (PRD §07 "avoid duplicate output").

import { db } from '@/lib/db';
import { approvedProofVersion, getApprovedDesignDoc } from '@/server/proofs/service';
import { renderDesign } from './render';
import { validateCsv } from './csv';
import { outputStorageKey } from './naming';
import { storage } from '@/server/storage';
import type { TemplateSpec, DesignDoc, Placeholder } from './spec';

export class ProductionError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface GenerateResult {
  jobId: string;
  status: string;
  files: { label: string; format: string; key: string }[];
  reused: boolean;
}

/** Load the template spec for an order's (approved) design. */
async function specForOrder(orderId: string): Promise<{ spec: TemplateSpec; productType: string }> {
  const item = await db.orderItem.findFirst({
    where: { orderId },
    include: { product: { include: { division: true, templates: true } } },
  });
  if (!item) throw new ProductionError(404, 'Order has no items.');
  const template = item.product.templates[0];
  if (!template) throw new ProductionError(422, 'Product has no template spec.');
  return { spec: template.spec as unknown as TemplateSpec, productType: item.product.slug };
}

/**
 * Generate print-ready files for an order. Enforces the approval gate.
 * If `csv` is provided, produces one output per valid row (variable data).
 */
export async function generateProduction(
  orderId: string,
  opts: { csv?: string } = {},
): Promise<GenerateResult> {
  // ---- Approval gate (PRD §08) ----
  const version = await approvedProofVersion(orderId);
  if (version === null) {
    throw new ProductionError(403, 'Production is locked: no approved proof for this order.');
  }

  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  const idempotencyKey = `${orderId}:v${version}${opts.csv ? ':csv' : ''}`;

  // ---- Idempotency (PRD §07) ----
  const existing = await db.productionJob.findUnique({
    where: { idempotencyKey },
    include: { printFiles: { include: { asset: true } } },
  });
  if (existing && existing.status === 'READY') {
    return {
      jobId: existing.id,
      status: existing.status,
      reused: true,
      files: existing.printFiles.map((f: any) => ({ label: f.label, format: f.format, key: f.asset.storageKey })),
    };
  }

  const approved = await getApprovedDesignDoc(orderId);
  if (!approved) throw new ProductionError(403, 'Approved design not found.');
  const { spec, productType } = await specForOrder(orderId);

  const job = existing
    ? await db.productionJob.update({ where: { id: existing.id }, data: { status: 'RUNNING', error: null, startedAt: new Date() } })
    : await db.productionJob.create({
        data: { orderId, status: 'RUNNING', proofVersion: version, idempotencyKey, startedAt: new Date() },
      });

  const files: { label: string; format: string; key: string }[] = [];

  try {
    if (opts.csv) {
      await generateCsvOutputs(order, spec, approved.doc, productType, opts.csv, job.id, files);
    } else {
      await generateSingleOutput(order, spec, approved.doc, productType, job.id, files);
    }

    await db.productionJob.update({ where: { id: job.id }, data: { status: 'READY', finishedAt: new Date() } });
    return { jobId: job.id, status: 'READY', files, reused: false };
  } catch (e) {
    await db.productionJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', error: e instanceof Error ? e.message : 'generation failed', finishedAt: new Date() },
    });
    // Do NOT mark the order production-ready if generation failed (PRD §07).
    throw e instanceof ProductionError ? e : new ProductionError(500, 'Print-file generation failed.');
  }
}

async function persistFile(
  job: string,
  orderId: string,
  humanId: string,
  productType: string,
  label: string,
  format: 'pdf' | 'png',
  rowKey: string | null,
  bytes: Buffer,
  files: { label: string; format: string; key: string }[],
) {
  const key = outputStorageKey(orderId, { orderHumanId: humanId, productType, date: new Date(), label, ext: format });
  await storage().put(key, bytes, format === 'pdf' ? 'application/pdf' : 'image/png');
  const asset = await db.asset.create({
    data: { kind: 'print', filename: key.split('/').pop()!, storageKey: key, mimeType: format === 'pdf' ? 'application/pdf' : 'image/png', byteSize: bytes.length },
  });
  await db.printFile.create({ data: { jobId: job, assetId: asset.id, label, format, rowKey } });
  files.push({ label, format, key });
}

async function generateSingleOutput(
  order: { id: string; humanId: string },
  spec: TemplateSpec,
  doc: DesignDoc,
  productType: string,
  jobId: string,
  files: { label: string; format: string; key: string }[],
) {
  const r = await renderDesign(doc, spec);
  await persistFile(jobId, order.id, order.humanId, productType, '001', 'pdf', null, r.pdf, files);
  await persistFile(jobId, order.id, order.humanId, productType, '001', 'png', null, r.png, files);
}

async function generateCsvOutputs(
  order: { id: string; humanId: string },
  spec: TemplateSpec,
  doc: DesignDoc,
  productType: string,
  csv: string,
  jobId: string,
  files: { label: string; format: string; key: string }[],
) {
  const placeholders: Placeholder[] = spec.placeholders ?? [];
  if (placeholders.length === 0) throw new ProductionError(422, 'Template has no variable-data placeholders.');

  const report = validateCsv(csv, placeholders);
  if (!report.ok) {
    throw new ProductionError(422, `CSV invalid: ${report.parseError ?? report.missingColumns.map((c) => `missing "${c}"`).join(', ')}`);
  }

  // Persist the CSV job + report.
  const srcKey = `orders/${order.id}/source_${Date.now()}.csv`;
  await storage().put(srcKey, Buffer.from(csv), 'text/csv');
  await db.csvJob.create({
    data: {
      jobId,
      sourceKey: srcKey,
      totalRows: report.totalRows,
      validRows: report.validRows,
      invalidRows: report.invalidRows,
      report: report as unknown as object,
    },
  });

  // One output per VALID row (PRD §07). Invalid rows are reported, not rendered.
  for (const row of report.rows) {
    if (!row.valid) continue;
    const merged: DesignDoc = mergePlaceholders(doc, placeholders, row.values);
    const r = await renderDesign(merged, spec);
    const label = row.values[placeholders[0].key] || String(row.rowIndex);
    await persistFile(jobId, order.id, order.humanId, productType, label, 'pdf', String(row.rowIndex), r.pdf, files);
    await persistFile(jobId, order.id, order.humanId, productType, label, 'png', String(row.rowIndex), r.png, files);
  }
}

/** Substitute placeholder text elements with row values. Placeholder elements
 *  in the doc are identified by an element whose text equals `{{key}}`. */
function mergePlaceholders(doc: DesignDoc, placeholders: Placeholder[], values: Record<string, string>): DesignDoc {
  const byKey = new Map(placeholders.map((p) => [p.key, p]));
  return {
    ...doc,
    elements: doc.elements.map((el) => {
      if (el.type !== 'text') return el;
      const m = el.text.match(/^\{\{(\w+)\}\}$/);
      if (!m) return el;
      const key = m[1];
      const ph = byKey.get(key);
      if (!ph || values[key] == null) return el;
      // Place the value in the placeholder rect with its alignment.
      return { ...el, text: values[key], rect: ph.rect, align: ph.align };
    }),
  };
}
