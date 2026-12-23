// Pure order state machine (PRD §11). No I/O — unit-testable in isolation.
// Status is defined locally (matching the Prisma enum) so this module has zero
// runtime dependencies and can be imported by tests without a generated client.
export type OrderStatus =
  | 'QUOTE'
  | 'ORDER'
  | 'ARTWORK'
  | 'PROOF'
  | 'PRODUCTION'
  | 'COMPLETED'
  | 'CANCELLED';

export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  QUOTE: ['ORDER', 'CANCELLED'],
  ORDER: ['ARTWORK', 'CANCELLED'],
  ARTWORK: ['PROOF', 'CANCELLED'],
  PROOF: ['PRODUCTION', 'ARTWORK', 'CANCELLED'], // back to artwork on revision
  PRODUCTION: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
