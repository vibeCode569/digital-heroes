import { describe, expect, it } from 'vitest';
import { BENEFITS, benefitsFor, canSaveAnotherDesign, effectiveTier } from '@/server/tiers/benefits';

describe('tier benefits', () => {
  it('gives the public tier no discount or priority', () => {
    expect(benefitsFor('PUBLIC')).toMatchObject({ priceDiscountPercent: 0, priorityProduction: false });
  });
  it('never gives subscribers less than the public', () => {
    const { PUBLIC: p, SUBSCRIBED: s } = BENEFITS;
    expect(s.priceDiscountPercent).toBeGreaterThanOrEqual(p.priceDiscountPercent);
    expect(s.priceDiscountPercent).toBeLessThan(1);
    expect(s.maxSavedDesigns).toBeGreaterThanOrEqual(p.maxSavedDesigns);
    expect(s.freeProofRevisions).toBeGreaterThanOrEqual(p.freeProofRevisions);
  });
});

describe('saved-design limit', () => {
  it.each(['PUBLIC', 'SUBSCRIBED'] as const)('stops %s at its maximum', (tier) => {
    const max = BENEFITS[tier].maxSavedDesigns;
    expect(canSaveAnotherDesign(max - 1, tier)).toBe(true);
    expect(canSaveAnotherDesign(max, tier)).toBe(false);
  });
});

describe('effective tier', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const sub = (end: Date | null) => ({ tier: 'SUBSCRIBED' as const, subscription: { currentPeriodEnd: end } });
  it('lapses when the period ends', () => {
    expect(effectiveTier(sub(new Date(now.getTime() + 1)), now)).toBe('SUBSCRIBED');
    expect(effectiveTier(sub(now), now)).toBe('PUBLIC');
  });
  it('treats a null end as open-ended and the PUBLIC column as final', () => {
    expect(effectiveTier(sub(null), now)).toBe('SUBSCRIBED');
    expect(effectiveTier({ ...sub(null), tier: 'PUBLIC' }, now)).toBe('PUBLIC');
  });
});
