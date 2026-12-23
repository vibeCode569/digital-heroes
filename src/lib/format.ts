// Pure formatting helpers (no 'use client') so both server and client components can import them.
export function money(pence: number, currency = 'GBP'): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(pence / 100);
}
