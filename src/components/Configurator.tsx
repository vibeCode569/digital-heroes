'use client';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { api, money } from '@/lib/client';

interface OptionValue { id: string; label: string }
interface Option { id: string; kind: string; label: string; required: boolean; values: OptionValue[] }
interface Product {
  id: string; slug: string; name: string; minQuantity: number; maxQuantity: number;
  options: Option[]; volumeTiers: { minQty: number; percentOff: number }[];
}
interface Quote {
  unitPrice: number; subtotal: number; discount: number; discountPercent: number;
  netExVat: number; vat: number; total: number;
  breakdown: { label: string; amount: number; note?: string }[];
}

export function Configurator({ product }: { product: Product }) {
  const router = useRouter();
  const [selection, setSelection] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const o of product.options) if (o.values[0]) init[o.id] = o.values[0].id;
    return init;
  });
  const [quantity, setQuantity] = useState<number>(Math.max(product.minQuantity, 1));
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);

  const fetchQuote = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = await api<Quote>('/api/pricing/quote', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, selection, quantity }),
      });
      setQuote(q);
    } catch (e) {
      setQuote(null);
      setError(e instanceof Error ? e.message : 'Could not price this configuration.');
    } finally {
      setLoading(false);
    }
  }, [product.id, selection, quantity]);

  // Debounced live recompute whenever selection/quantity changes.
  useEffect(() => {
    const t = setTimeout(fetchQuote, 180);
    return () => clearTimeout(t);
  }, [fetchQuote]);

  const tiers = useMemo(
    () => [...product.volumeTiers].sort((a, b) => a.minQty - b.minQty),
    [product.volumeTiers],
  );

  async function order() {
    setAdding(true);
    setError(null);
    try {
      // Go straight to checkout with a single-line cart (kept in the URL state).
      const payload = { items: [{ productId: product.id, selection, quantity }] };
      sessionStorage.setItem('dh_cart', JSON.stringify(payload));
      router.push('/checkout');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start checkout.');
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      {/* Options */}
      <div className="space-y-6">
        {product.options.map((opt) => (
          <fieldset key={opt.id}>
            <legend className="label mb-2">{opt.label}</legend>
            <div className="flex flex-wrap gap-2">
              {opt.values.map((v) => {
                const active = selection[opt.id] === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelection((s) => ({ ...s, [opt.id]: v.id }))}
                    className={`rounded-lg border px-3 py-2 text-sm transition-colors ${
                      active ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-surface hover:border-ink/30'
                    }`}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <div>
          <label htmlFor="qty" className="label mb-2 block">Quantity</label>
          <input
            id="qty"
            type="number"
            min={product.minQuantity}
            max={product.maxQuantity}
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
            className="field max-w-[160px]"
          />
          {tiers.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Volume discounts: {tiers.map((t) => `${t.minQty}+ → ${Math.round(t.percentOff * 100)}%`).join(' · ')}
            </p>
          )}
        </div>
      </div>

      {/* Live price panel */}
      <aside className="card h-fit p-5 lg:sticky lg:top-20">
        <div className="label">Instant price</div>
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {quote && !error && (
          <>
            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-sm text-muted">Per unit</span>
              <span className="font-mono">{money(quote.unitPrice)}</span>
            </div>
            <div className="mt-4 border-t border-line pt-4 text-sm">
              {quote.breakdown.map((b, i) => (
                <div key={i} className="flex justify-between py-0.5 text-muted">
                  <span>{b.label}{b.note ? ` · ${b.note}` : ''}</span>
                  <span className={`font-mono ${b.amount < 0 ? 'text-pine' : ''}`}>{money(b.amount)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
              <span className="font-semibold">Total (inc VAT)</span>
              <span className="font-display text-2xl font-bold">{money(quote.total)}</span>
            </div>
          </>
        )}
        {loading && !quote && <p className="mt-3 text-sm text-muted">Pricing…</p>}

        <button onClick={order} disabled={adding || !quote} className="btn-accent mt-5 w-full">
          {adding ? 'Starting…' : 'Configure & order'}
        </button>
        <p className="mt-2 text-center text-xs text-muted">Price confirmed again at checkout.</p>
      </aside>
    </div>
  );
}
