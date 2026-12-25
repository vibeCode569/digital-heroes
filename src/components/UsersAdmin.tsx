'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

interface AdminUser {
  id: string; email: string; name: string | null; company: string | null;
  role: 'CUSTOMER' | 'ADMIN'; tier: 'PUBLIC' | 'SUBSCRIBED'; active: boolean; createdAt: string; orderCount: number;
}

// Admin user management (PRD §11): list/search, change role, (de)activate.
export function UsersAdmin({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [filters, setFilters] = useState({ query: '', role: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
    try {
      setUsers(await api<AdminUser[]>(`/api/admin/users?${qs}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed.');
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(load, 200); // debounce search typing
    return () => clearTimeout(t);
  }, [load]);

  async function patch(id: string, change: { role?: string; active?: boolean; tier?: string }) {
    setBusy(id); setError(null);
    try {
      await api(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(change) });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Update failed.'); }
    finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-bold">Users</h1>
          <p className="mt-1 text-muted">Manage roles and account access.</p>
        </div>
        <Link href="/admin" className="btn-ghost">← Production console</Link>
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="card mt-6 grid gap-3 p-4 sm:grid-cols-2">
        <input placeholder="Search email or name" value={filters.query} onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))} className="field" />
        <select value={filters.role} onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value }))} className="field">
          <option value="">All roles</option>
          <option value="CUSTOMER">Customer</option>
          <option value="ADMIN">Admin</option>
        </select>
      </div>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="label border-b border-line text-left">
              <th className="py-2">User</th><th>Company</th><th>Role</th><th>Plan</th><th>Orders</th><th>Joined</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {users === null && !error && <tr><td colSpan={8} className="py-8 text-center text-muted">Loading…</td></tr>}
            {users?.map((u) => {
              const self = u.id === currentUserId;
              return (
                <tr key={u.id} className="border-b border-line/60">
                  <td className="py-3">
                    <div className="font-medium">{u.name ?? '—'}{self && <span className="pill ml-2 border-line">you</span>}</div>
                    <div className="text-muted">{u.email}</div>
                  </td>
                  <td className="text-muted">{u.company ?? '—'}</td>
                  <td>
                    <select value={u.role} disabled={busy === u.id || self} onChange={(e) => patch(u.id, { role: e.target.value })} className="field py-1 text-xs" aria-label={`Role for ${u.email}`}>
                      <option value="CUSTOMER">Customer</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                  </td>
                  <td>
                    <select value={u.tier} disabled={busy === u.id} onChange={(e) => patch(u.id, { tier: e.target.value })} className="field py-1 text-xs" aria-label={`Plan for ${u.email}`}>
                      <option value="PUBLIC">Public</option>
                      <option value="SUBSCRIBED">Subscribed</option>
                    </select>
                  </td>
                  <td className="text-muted">{u.orderCount}</td>
                  <td className="text-muted">{new Date(u.createdAt).toLocaleDateString('en-GB')}</td>
                  <td><span className={`pill ${u.active ? 'border-line text-pine' : 'border-red-300 text-red-700'}`}>{u.active ? 'Active' : 'Deactivated'}</span></td>
                  <td className="text-right">
                    <button onClick={() => patch(u.id, { active: !u.active })} disabled={busy === u.id || self} title={self ? 'You cannot deactivate your own account' : ''} className="btn-ghost px-2 py-1 text-xs">
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {users?.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-muted">No users match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
