// Print-area constraint validation (PRD §06).
// The backend enforces that every artwork element sits inside the template's
// printable region. This runs at design-save time AND before production so that
// "invalid artwork cannot reach production output".
//
// Rotation is accounted for by testing the element's axis-aligned bounding box
// after rotation about its own centre.

import type { DesignDoc, DesignElement, Rect, TemplateSpec } from './spec';

export interface PrintAreaViolation {
  elementId: string;
  reason: 'OUT_OF_BOUNDS' | 'ZERO_SIZE' | 'OVERSIZE';
  message: string;
}

export interface PrintAreaResult {
  valid: boolean;
  violations: PrintAreaViolation[];
}

const EPS = 0.01; // mm tolerance for float noise

/** Axis-aligned bounding box of a rect rotated `deg` degrees about its centre. */
export function rotatedBounds(rect: Rect, deg: number): Rect {
  if (!deg) return rect;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const bw = rect.w * cos + rect.h * sin;
  const bh = rect.w * sin + rect.h * cos;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.y + inner.h <= outer.y + outer.h + EPS
  );
}

function elementRect(el: DesignElement): Rect {
  return el.rect;
}

export function validateElement(el: DesignElement, spec: TemplateSpec): PrintAreaViolation | null {
  const rect = elementRect(el);
  if (rect.w <= EPS || rect.h <= EPS) {
    return { elementId: el.id, reason: 'ZERO_SIZE', message: 'Element has zero or negative size.' };
  }
  const bounds = rotatedBounds(rect, 'rotation' in el ? el.rotation : 0);
  if (bounds.w > spec.printArea.w + EPS || bounds.h > spec.printArea.h + EPS) {
    return {
      elementId: el.id,
      reason: 'OVERSIZE',
      message: 'Element is larger than the printable area.',
    };
  }
  if (!contains(spec.printArea, bounds)) {
    return {
      elementId: el.id,
      reason: 'OUT_OF_BOUNDS',
      message: 'Element extends outside the printable area.',
    };
  }
  return null;
}

export function validateDesign(doc: DesignDoc, spec: TemplateSpec): PrintAreaResult {
  const violations: PrintAreaViolation[] = [];
  for (const el of doc.elements) {
    const v = validateElement(el, spec);
    if (v) violations.push(v);
  }
  return { valid: violations.length === 0, violations };
}
