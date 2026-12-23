// Output file naming + directory layout (PRD §07).
//   Convention: OrderID_ProductType_Date_Output
//   Grouping:   storage/orders/<orderId>/<file>
//
// Kept pure so it is unit-testable and identical everywhere outputs are named.

export interface NamingInput {
  orderHumanId: string; // e.g. "DH-2026-000123"
  productType: string; // division/product slug, e.g. "race-numbers"
  date: Date;
  label: string; // the <Output> token: an index, row key, or "proof"
  ext: 'pdf' | 'png';
}

/** Sanitise a token for safe, predictable filenames. */
export function sanitizeToken(token: string): string {
  return token
    .trim()
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function yyyymmdd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/** The filename only (no directory). */
export function outputFilename(input: NamingInput): string {
  const parts = [
    sanitizeToken(input.orderHumanId),
    sanitizeToken(input.productType),
    yyyymmdd(input.date),
    sanitizeToken(input.label),
  ];
  return `${parts.join('_')}.${input.ext}`;
}

/** Sanitise a directory/id segment: keep it filesystem-safe but preserve
 *  underscores (ids such as cuids are already safe; we only strip path chars). */
export function sanitizeIdSegment(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** Full storage key, grouped in an order-based directory. */
export function outputStorageKey(orderId: string, input: NamingInput): string {
  return `orders/${sanitizeIdSegment(orderId)}/${outputFilename(input)}`;
}
