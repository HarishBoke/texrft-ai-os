import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Clock,
  FileSpreadsheet,
  History,
  Trash2,
  Plus,
  Play,
  Users,
} from 'lucide-react';
import { api } from '../api/client';

export function GovernanceAdmin({ onRequireAuth }: { onRequireAuth: () => void }) {
  const [users, setUsers] = useState<any[]>([]);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [u, k, a, s] = await Promise.all([
      api.getUsers(),
      api.getApiKeys(),
      api.getAuditLogs(50),
      api.getSchedules(),
    ]);
    setUsers(u.users);
    setApiKeys(k.api_keys);
    setAuditLogs(a.audit_logs);
    setSchedules(s.schedules);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    setError(null);
    try {
      const res = await api.createApiKey(keyName.trim(), ['mcp:read', 'mcp:write', 'api:read', 'api:write']);
      setNewRawKey(res.raw_key);
      setKeyName('');
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleRevokeKey(id: string) {
    setError(null);
    try {
      await api.revokeApiKey(id);
      setNotice(`Revoked API key ${id}`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleRunSchedule(jobId: string) {
    setError(null);
    try {
      const res = await api.runSchedule(jobId);
      setNotice(`Executed shift job: ${res.summary}`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-blue-700">
            GA Security, Governance &amp; Compliance
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            RBAC Team Access, Scoped MCP API Keys, Shift Schedules &amp; Audit Trail
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['orders', 'dye_batches', 'fabric_rolls', 'audit_logs'] as const).map((ds) => (
            <a
              key={ds}
              href={`/api/v1/export/${ds}.csv`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              {ds.replace('_', ' ')} CSV
            </a>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Top Grid: Scoped MCP Keys + Automated Shift Schedules */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Scoped MCP &amp; REST API Keys (Owner Only)
            </h2>
          </div>

          <form onSubmit={handleCreateKey} className="mb-4 flex gap-2">
            <input
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="e.g., Datacolor Edge Agent or Claude Desktop"
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-blue-500 focus:bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Issue Key
            </button>
          </form>

          {newRawKey && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
              <div className="font-semibold text-amber-900">
                Copy this key now — it is hashed in storage and will not be shown again:
              </div>
              <code className="mt-1 block break-all rounded bg-white px-2 py-1 font-mono text-[11px] text-slate-900 ring-1 ring-amber-200">
                {newRawKey}
              </code>
            </div>
          )}

          <div className="space-y-2">
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{k.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {k.key_prefix} · {k.scopes.join(', ')}
                  </div>
                </div>
                {k.revoked ? (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                    Revoked
                  </span>
                ) : (
                  <button
                    onClick={() => handleRevokeKey(k.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" /> Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Automated Shift Schedules (APScheduler)
            </h2>
          </div>
          <div className="space-y-2.5">
            {schedules.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.cron_label} · Next: <span className="font-mono">{s.next_run_utc}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-teal-700">Last: {s.last_summary}</div>
                </div>
                <button
                  onClick={() => handleRunSchedule(s.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
                >
                  <Play className="h-3 w-3" /> Run
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Team RBAC Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">Mill Users &amp; RBAC Roles</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="pb-2">Name</th>
                <th className="pb-2">Email</th>
                <th className="pb-2">Role</th>
                <th className="pb-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 font-semibold text-slate-900">{u.name}</td>
                  <td className="py-2.5 font-mono text-slate-600">{u.email}</td>
                  <td className="py-2.5">
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700">
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 text-emerald-700">
                    <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
                    Active
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Immutable Compliance Audit Trail (OEKO-TEX / GOTS / Buyer Audits)
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-400">{auditLogs.length} records</span>
        </div>
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="pb-2 pr-3">Timestamp</th>
                <th className="pb-2 pr-3">Actor &amp; Role</th>
                <th className="pb-2 pr-3">Action</th>
                <th className="pb-2 pr-3">Entity</th>
                <th className="pb-2">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{l.created_at}</td>
                  <td className="py-2 pr-3">
                    <span className="font-semibold text-slate-800">{l.actor_name}</span>{' '}
                    <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-600">
                      {l.actor_role}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-blue-700">
                    {l.action}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                    {l.entity_type}:{l.entity_id}
                  </td>
                  <td className="py-2 text-slate-600">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
