// Pricing domain types — deliberately Prisma-free so the engine is a pure,
// unit-testable function. The API layer maps DB rows into these shapes.

export interface PricingOptionValue {
  id: string;
  label: string;
  surcharge: number; // pence, per unit
  multiplier: number; // multiplies per-unit subtotal
  widthMm?: number | null;
  heightMm?: number | null;
}

export interface PricingOption {
  id: string;
  kind: 'SIZE' | 'MATERIAL' | 'ORIENTATION' | 'FINISH' | 'OTHER';
  label: string;
  required: boolean;
  values: PricingOptionValue[];
}

export interface PricingVolumeTier {
  minQty: number;
  percentOff: number; // 0..1
}

export interface PricingProduct {
  id: string;
  name: string;
  basePrice: number; // pence per unit
  areaPricePerCm2: number; // pence per cm² per unit
  setupFee: number; // pence, one-off
  minQuantity: number;
  maxQuantity: number;
  options: PricingOption[];
  volumeTiers: PricingVolumeTier[];
}

export interface PricingSelection {
  // optionId -> selected valueId
  [optionId: string]: string;
}

export interface PricingInput {
  product: PricingProduct;
  selection: PricingSelection;
  quantity: number;
  vatRate: number; // e.g. 0.20
  tierDiscountPercent?: number; // 0..1, from the customer's tier (server-side only)
}

export interface PricingLineExplain {
  label: string;
  amount: number; // pence (can be negative for discount)
  note?: string;
}

export interface PricingResult {
  ok: true;
  currency: string;
  quantity: number;
  unitPrice: number; // pence, ex-VAT, after per-unit surcharges/multipliers
  subtotal: number; // pence, ex-VAT, before discount, incl setup fee
  discount: number; // pence removed: volume + tier discounts
  discountPercent: number; // 0..1, the volume tier only
  tierDiscount: number; // pence, the part of `discount` from the customer's tier
  netExVat: number; // subtotal - discount
  vat: number; // pence
  total: number; // pence, inc-VAT
  breakdown: PricingLineExplain[];
  selectedValues: { optionLabel: string; valueLabel: string }[];
  areaCm2?: number;
}

export interface PricingError {
  ok: false;
  code:
    | 'QUANTITY_RANGE'
    | 'MISSING_REQUIRED_OPTION'
    | 'UNKNOWN_OPTION'
    | 'UNKNOWN_VALUE'
    | 'INVALID_INPUT';
  message: string;
  field?: string;
}

export type PricingOutcome = PricingResult | PricingError;
