// ─────────────────────────────────────────────────────────────────────────────
// THE PRICING ENGINE (PRD §02, §05)
//
// Single source of truth for price. Used by:
//   - the live calculator (via /api/pricing/quote)
//   - checkout (server recomputes; never trusts the client)
//   - the order backend (persists the breakdown)
//
// It is a pure function of (product data, selection, quantity, vatRate). No DB,
// no I/O — so it is deterministic and fully unit-testable, and the frontend
// CANNOT manipulate authoritative pricing: the client only sends selections and
// a quantity; all money is computed here from server-held product data.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  PricingInput,
  PricingOutcome,
  PricingLineExplain,
  PricingOptionValue,
} from './types';

/** Round half-up to whole pence. Inputs are already in pence but multipliers
 *  can produce fractions. */
function roundPence(n: number): number {
  return Math.round(n + Number.EPSILON);
}

export function computePrice(input: PricingInput): PricingOutcome {
  const { product, selection, quantity, vatRate, tierDiscountPercent = 0 } = input;

  // ---- Validate quantity ----
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, code: 'QUANTITY_RANGE', message: 'Quantity must be a positive whole number.', field: 'quantity' };
  }
  if (quantity < product.minQuantity || quantity > product.maxQuantity) {
    return {
      ok: false,
      code: 'QUANTITY_RANGE',
      message: `Quantity must be between ${product.minQuantity} and ${product.maxQuantity}.`,
      field: 'quantity',
    };
  }
  if (vatRate < 0 || vatRate > 1) {
    return { ok: false, code: 'INVALID_INPUT', message: 'VAT rate out of range.', field: 'vatRate' };
  }

  if (tierDiscountPercent < 0 || tierDiscountPercent > 1) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Discount out of range.' };
  }

  // ---- Resolve selected option values ----
  const resolved: { optionLabel: string; value: PricingOptionValue }[] = [];
  for (const option of product.options) {
    const chosenId = selection[option.id];
    if (!chosenId) {
      if (option.required) {
        return {
          ok: false,
          code: 'MISSING_REQUIRED_OPTION',
          message: `Please choose a ${option.label}.`,
          field: option.id,
        };
      }
      continue;
    }
    const value = option.values.find((v) => v.id === chosenId);
    if (!value) {
      return { ok: false, code: 'UNKNOWN_VALUE', message: `Invalid ${option.label}.`, field: option.id };
    }
    resolved.push({ optionLabel: option.label, value });
  }

  // Guard against unknown option ids sent by a tampering client.
  for (const optionId of Object.keys(selection)) {
    if (!product.options.some((o) => o.id === optionId)) {
      return { ok: false, code: 'UNKNOWN_OPTION', message: 'Unknown option in selection.', field: optionId };
    }
  }

  const breakdown: PricingLineExplain[] = [];

  // ---- Per-unit base ----
  let perUnit = product.basePrice;
  if (product.basePrice > 0) {
    breakdown.push({ label: 'Base price', amount: product.basePrice, note: 'per unit' });
  }

  // ---- Area pricing (large-format): driven by a SIZE value's dimensions ----
  let areaCm2: number | undefined;
  const sizeVal = resolved.find((r) => r.value.widthMm != null && r.value.heightMm != null);
  if (product.areaPricePerCm2 > 0 && sizeVal?.value.widthMm && sizeVal?.value.heightMm) {
    areaCm2 = (sizeVal.value.widthMm / 10) * (sizeVal.value.heightMm / 10);
    const areaCost = roundPence(areaCm2 * product.areaPricePerCm2);
    perUnit += areaCost;
    breakdown.push({ label: 'Area', amount: areaCost, note: `${areaCm2.toFixed(1)} cm² per unit` });
  }

  // ---- Flat surcharges from options (added per unit) ----
  for (const { optionLabel, value } of resolved) {
    if (value.surcharge && value.surcharge !== 0) {
      perUnit += value.surcharge;
      breakdown.push({ label: `${optionLabel}: ${value.label}`, amount: value.surcharge, note: 'per unit' });
    }
  }

  // ---- Multipliers from options (applied to per-unit subtotal) ----
  let multiplier = 1;
  const multiplierNotes: string[] = [];
  for (const { optionLabel, value } of resolved) {
    if (value.multiplier && value.multiplier !== 1) {
      multiplier *= value.multiplier;
      multiplierNotes.push(`${optionLabel}: ${value.label} ×${value.multiplier}`);
    }
  }
  if (multiplier !== 1) {
    const before = perUnit;
    perUnit = roundPence(perUnit * multiplier);
    breakdown.push({
      label: 'Material / finish multiplier',
      amount: perUnit - before,
      note: multiplierNotes.join(', '),
    });
  }

  const unitPrice = roundPence(perUnit);

  // ---- Line subtotal (ex-VAT) + one-off setup fee ----
  const lineSubtotal = unitPrice * quantity;
  let subtotal = lineSubtotal;
  if (product.setupFee > 0) {
    subtotal += product.setupFee;
    breakdown.push({ label: 'Setup fee', amount: product.setupFee, note: 'one-off' });
  }

  // ---- Volume discount: highest tier whose minQty <= quantity ----
  const applicableTier = [...product.volumeTiers]
    .filter((t) => quantity >= t.minQty)
    .sort((a, b) => b.minQty - a.minQty)[0];
  const discountPercent = applicableTier ? applicableTier.percentOff : 0;
  // Discount applies to the per-unit line only, not the one-off setup fee.
  const volumeDiscount = roundPence(lineSubtotal * discountPercent);
  if (volumeDiscount > 0) {
    breakdown.push({
      label: `Volume discount (${Math.round(discountPercent * 100)}%)`,
      amount: -volumeDiscount,
      note: `from ${applicableTier!.minQty}+ units`,
    });
  }

  // ---- Subscriber discount: after volume discount, before VAT ----
  const tierDiscount = roundPence((subtotal - volumeDiscount) * tierDiscountPercent);
  if (tierDiscount > 0) {
    breakdown.push({
      label: `Subscriber discount (${Math.round(tierDiscountPercent * 100)}%)`,
      amount: -tierDiscount,
    });
  }

  const discount = volumeDiscount + tierDiscount;
  const netExVat = subtotal - discount;

  // ---- VAT (inclusive total shown; §05) ----
  const vat = roundPence(netExVat * vatRate);
  const total = netExVat + vat;
  breakdown.push({ label: `VAT (${Math.round(vatRate * 100)}%)`, amount: vat });

  return {
    ok: true,
    currency: 'GBP',
    quantity,
    unitPrice,
    subtotal,
    discount,
    discountPercent,
    tierDiscount,
    netExVat,
    vat,
    total,
    breakdown,
    selectedValues: resolved.map((r) => ({ optionLabel: r.optionLabel, valueLabel: r.value.label })),
    areaCm2,
  };
}

/** Format pence as a currency string. Presentation helper. */
export function formatMoney(pence: number, currency = 'GBP'): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(pence / 100);
}
