// Placeholder fitting rules (PRD §07): shrink-to-fit, horizontal tracking,
// and min/max font size, so variable content always fits the print area.
//
// We approximate glyph advance with a per-font average character-width ratio
// (fraction of font size). This is deterministic and good enough to decide a
// font size + tracking that guarantees the string fits the placeholder width;
// the renderer then draws with the returned size/tracking. Kept pure + tested.

import type { Placeholder } from './spec';

const PT_PER_MM = 72 / 25.4;

export interface FitResult {
  text: string;
  fontSizePt: number;
  trackingEm: number; // letter-spacing as a fraction of em (can be negative)
  fits: boolean;
  overflow: boolean; // true if even at min size + max tracking it won't fit
}

// Average advance width as a fraction of font size for a typical sans face.
const AVG_ADVANCE_RATIO = 0.52;
// How tight we are willing to track before giving up (negative = tighter).
const MIN_TRACKING_EM = -0.06;

/** Estimated rendered width in mm for a string at a given pt size + tracking. */
export function estimateWidthMm(text: string, fontSizePt: number, trackingEm: number): number {
  if (text.length === 0) return 0;
  const sizeMm = fontSizePt / PT_PER_MM;
  const perChar = sizeMm * (AVG_ADVANCE_RATIO + trackingEm);
  // tracking applies between glyphs; approximate as per-char for simplicity.
  return Math.max(0, perChar * text.length);
}

/**
 * Fit `value` into a placeholder. Strategy:
 *  1. Start at fontMax, shrink toward fontMin until it fits the width.
 *  2. If still too wide at fontMin, apply negative tracking down to MIN_TRACKING_EM.
 *  3. If it still overflows, report overflow=true (caller decides: reject row).
 */
export function fitText(value: string, ph: Placeholder): FitResult {
  const maxWidth = ph.rect.w;
  const text = value;

  // Try decreasing font size at normal tracking.
  for (let size = ph.fontMax; size >= ph.fontMin; size -= 0.5) {
    if (estimateWidthMm(text, size, 0) <= maxWidth) {
      return { text, fontSizePt: round1(size), trackingEm: 0, fits: true, overflow: false };
    }
  }

  // At min size, tighten tracking.
  for (let tracking = 0; tracking >= MIN_TRACKING_EM; tracking -= 0.01) {
    if (estimateWidthMm(text, ph.fontMin, tracking) <= maxWidth) {
      return {
        text,
        fontSizePt: round1(ph.fontMin),
        trackingEm: round3(tracking),
        fits: true,
        overflow: false,
      };
    }
  }

  // Cannot fit even at the tightest allowed.
  return {
    text,
    fontSizePt: round1(ph.fontMin),
    trackingEm: MIN_TRACKING_EM,
    fits: false,
    overflow: true,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
