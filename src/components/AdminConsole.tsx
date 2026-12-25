'use client';
import { Fragment, useEffect, useState, useCallback } from 'react';
import { api, money } from '@/lib/client';

const PIPELINE = ['QUOTE', 'ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED'] as const;
const NEXT: Record<string, string | null> = {
  QUOTE: 'ORDER', ORDER: 'ARTWORK', ARTWORK: 'PROOF', PROOF: 'PRODUCTION', PRODUCTION: 'COMPLETED', COMPLETED: null, CANCELLED: null,
};

interface AdminOrder {
  id: string; humanId: string; status: string; total: number; createdAt: string;
  user: { email: string; name: string | null };
  items: { product: { name: string }; quantity: number }[];
  payment: { status: string } | null;
  proofs: { version: number; status: string }[];
  productionJob: { status: string } | null;
  priority: boolean;
}
interface PrintFileInfo {
  id: string; label: string; format: string; rowKey: string | null;
  asset: { storageKey: string; filename: string; byteSize: number };
}
interface Reports {
  totalOrders: number; paidOrders: number; revenuePence: number;
  productFamilyThroughput: Record<string, number>;
  statusCounts: Record<string, number>;
}

export function AdminConsole() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [reports, setReports] = useState<Reports | null>(null);
  const [filters, setFilters] = useState({ status: '', customer: '', product: '', from: '', to: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Expand-on-demand print-file list per order (keeps the list query light).
  const [open, setOpen] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, PrintFileInfo[] | 'loading'>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  async function toggleFiles(id: string) {
    if (open === id) { setOpen(null); return; }
    setOpen(id);
    setFiles((f) => ({ ...f, [id]: 'loading' }));
    try {
      const r = await api<{ order: { productionJob?: { printFiles: PrintFileInfo[] } | null } }>(`/api/orders/${id}`);
      setFiles((f) => ({ ...f, [id]: r.order.productionJob?.printFiles ?? [] }));
    } catch (e) {
      setFiles((f) => { const n = { ...f }; delete n[id]; return n; });
      setOpen(null);
      setError(e instanceof Error ? e.message : 'Could not load files.');
    }
  }

  const load = useCallback(async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
    try {
      const [o, r] = await Promise.all([
        api<AdminOrder[]>(`/api/admin/orders?${qs}`),
        api<Reports>('/api/admin/reports'),
      ]);
      setOrders(o); setReports(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed.');
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  async function advance(id: string, to: string) {
    setBusy(id); setError(null);
    try {
      await api(`/api/admin/orders/${id}/status`, { method: 'POST', body: JSON.stringify({ to }) });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Transition failed.'); }
    finally { setBusy(null); }
  }

  async function generate(id: string) {
    setBusy(id); setError(null);
    try {
      const r = await api<{ files: unknown[] }>(`/api/admin/production/${id}/generate`, { method: 'POST', body: '{}' });
      await load();
      alert(`Generated ${r.files.length} print file(s).`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Generation failed.'); }
    finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold">Production console</h1>
      <p className="mt-1 text-muted">Every job from quote to completed, in one queue.</p>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {/* Reports */}
      {reports && (
        <div className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <Metric label="Total orders" value={String(reports.totalOrders)} />
          <Metric label="Paid orders" value={String(reports.paidOrders)} />
          <Metric label="Revenue" value={money(reports.revenuePence)} />
          <Metric label="In production" value={String(reports.statusCounts['PRODUCTION'] ?? 0)} />
        </div>
      )}
      {reports && Object.keys(reports.productFamilyThroughput).length > 0 && (
        <div className="card mt-4 p-4">
          <div className="label mb-2">Product-family throughput (units)</div>
          <div className="flex flex-wrap gap-3 text-sm">
            {Object.entries(reports.productFamilyThroughput).map(([k, v]) => (
              <span key={k} className="pill border-line">{k}: {v}</span>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="card mt-6 grid gap-3 p-4 sm:grid-cols-5">
        <select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))} className="field">
          <option value="">All statuses</option>
          {PIPELINE.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <input placeholder="Customer" value={filters.customer} onChange={(e) => setFilters((f) => ({ ...f, customer: e.target.value }))} className="field" />
        <input placeholder="Product / division" value={filters.product} onChange={(e) => setFilters((f) => ({ ...f, product: e.target.value }))} className="field" />
        <input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} className="field" />
        <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} className="field" />
      </div>

      {/* Job table */}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="label border-b border-line text-left">
              <th className="py-2">Order</th><th>Customer</th><th>Items</th><th>Status</th><th>Proof</th><th>Files</th><th>Total</th><th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const next = NEXT[o.status];
              const proof = o.proofs[0];
              const unlocked = proof?.status === 'APPROVED';
              return (
                <Fragment key={o.id}>
                <tr className="border-b border-line/60">
                  <td className="py-3 font-medium">{o.humanId}{o.priority && <span className="pill ml-2 border-accent text-accent">priority</span>}</td>
                  <td className="text-muted">{o.user.name ?? o.user.email}</td>
                  <td className="text-muted">{o.items.map((i) => `${i.quantity}× ${i.product.name}`).join(', ')}</td>
                  <td><span className="pill border-line">{o.status}</span></td>
                  <td className="text-muted">{proof ? `v${proof.version} ${proof.status.replace(/_/g, ' ').toLowerCase()}` : '—'}</td>
                  <td>{o.productionJob ? (<>
                    <span className="pill border-line">{o.productionJob.status}</span>
                    {o.productionJob.status === 'READY' && (
                      <button onClick={() => toggleFiles(o.id)} className="ml-2 text-xs underline">{open === o.id ? 'Hide' : 'Download'}</button>
                    )}
                  </>) : (unlocked ? <span className="text-pine">unlocked</span> : <span className="text-muted">locked</span>)}</td>
                  <td className="font-mono">{money(o.total)}</td>
                  <td className="whitespace-nowrap text-right">
                    {o.status === 'PROOF' && unlocked && (
                      <button onClick={() => generate(o.id)} disabled={busy === o.id} className="btn-accent mr-1 px-2 py-1 text-xs">Generate files</button>
                    )}
                    {next && (
                      <button onClick={() => advance(o.id, next)} disabled={busy === o.id || (o.status === 'PROOF' && !unlocked)} className="btn-ghost px-2 py-1 text-xs" title={o.status === 'PROOF' && !unlocked ? 'Proof must be approved first' : ''}>
                        → {next}
                      </button>
                    )}
                  </td>
                </tr>
                {open === o.id && (
                  <tr className="border-b border-line/60 bg-black/[0.02]">
                    <td colSpan={8} className="px-3 py-3">
                      <FileList list={files[o.id]} expanded={!!showAll[o.id]} onToggle={() => setShowAll((m) => ({ ...m, [o.id]: !m[o.id] }))} />
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
            {orders.length === 0 && (
              <tr><td colSpan={8} className="py-8 text-center text-muted">No jobs match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const COLLAPSED_COUNT = 5;

/** Download links to admin-only print files. Many per-row CSV outputs are grouped with a count + show-all. */
function FileList({ list, expanded, onToggle }: { list: PrintFileInfo[] | 'loading' | undefined; expanded: boolean; onToggle: () => void }) {
  if (!list || list === 'loading') return <span className="text-muted">Loading files…</span>;
  if (list.length === 0) return <span className="text-muted">No files generated.</span>;
  const rowFiles = list.filter((f) => f.rowKey);
  const singles = list.filter((f) => !f.rowKey);
  const shownRows = expanded ? rowFiles : rowFiles.slice(0, COLLAPSED_COUNT);
  const link = (f: PrintFileInfo) => (
    <li key={f.id}>
      {/* Catch-all route is admin-authorised for kind="print" assets. */}
      <a href={`/api/files/${f.asset.storageKey.split('/').map(encodeURIComponent).join('/')}`} download={f.asset.filename} rel="noopener" className="font-mono text-xs underline">
        {f.asset.filename}
      </a>
      <span className="ml-2 text-xs text-muted">{f.label} · {f.format.toUpperCase()}</span>
    </li>
  );
  return (
    <div>
      <ul className="space-y-1">{singles.map(link)}</ul>
      {rowFiles.length > 0 && (
        <div className={singles.length ? 'mt-3' : ''}>
          <div className="label mb-1">{rowFiles.length} per-row file{rowFiles.length === 1 ? '' : 's'} (CSV)</div>
          <ul className="space-y-1">{shownRows.map(link)}</ul>
          {rowFiles.length > COLLAPSED_COUNT && (
            <button onClick={onToggle} className="mt-1 text-xs underline">{expanded ? 'Show fewer' : `Show all ${rowFiles.length}`}</button>
          )}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <div className="label">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold">{value}</div>
    </div>
  );
}
