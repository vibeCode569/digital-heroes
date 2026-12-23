'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

interface Proof {
  version: number;
  status: string;
  isCurrent: boolean;
  events: { type: string; comment: string | null; createdAt: string }[];
}

// Customer-facing proof approval (PRD §08). Only the current, pending version
// can be acted on — the backend enforces this; the UI mirrors it.
export function ProofPanel({ orderId, proofs }: { orderId: string; proofs: Proof[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const current = proofs.find((p) => p.isCurrent);

  async function approve(version: number) {
    setBusy(true); setError(null);
    try {
      await api(`/api/orders/${orderId}/proofs/${version}/approve`, { method: 'POST' });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not approve.');
    } finally { setBusy(false); }
  }

  async function requestChanges(version: number) {
    if (!comment.trim()) { setError('Please describe the change.'); return; }
    setBusy(true); setError(null);
    try {
      await api(`/api/orders/${orderId}/proofs/${version}/request-changes`, {
        method: 'POST', body: JSON.stringify({ comment }),
      });
      setComment('');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit.');
    } finally { setBusy(false); }
  }

  if (proofs.length === 0) {
    return <p className="text-sm text-muted">No proof has been generated yet. Once your artwork is submitted, a proof will appear here for approval.</p>;
  }

  return (
    <div>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <ol className="space-y-3">
        {proofs.map((p) => (
          <li key={p.version} className={`rounded-lg border p-4 ${p.isCurrent ? 'border-accent' : 'border-line opacity-70'}`}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Proof v{p.version}</span>
              <span className="pill border-line">{p.status.replace(/_/g, ' ').toLowerCase()}</span>
            </div>
            {p.events.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {p.events.map((e, i) => (
                  <li key={i}>• {e.type.replace(/_/g, ' ').toLowerCase()}{e.comment ? `: "${e.comment}"` : ''} — {new Date(e.createdAt).toLocaleString()}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>

      {current && (current.status === 'PENDING_REVIEW' || current.status === 'REVISION_REQUESTED') && (
        <div className="mt-4 rounded-lg border border-line p-4">
          <p className="label mb-2">Review proof v{current.version}</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => approve(current.version)} disabled={busy} className="btn-accent">Approve proof</button>
          </div>
          <div className="mt-3">
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Or describe a change you'd like…"
              className="field min-h-[72px]"
            />
            <button onClick={() => requestChanges(current.version)} disabled={busy} className="btn-ghost mt-2">Request changes</button>
          </div>
          <p className="mt-2 text-xs text-muted">Production files unlock only after you approve a proof.</p>
        </div>
      )}
      {current?.status === 'APPROVED' && (
        <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
          Proof v{current.version} approved — your order can now move into production.
        </p>
      )}
    </div>
  );
}
