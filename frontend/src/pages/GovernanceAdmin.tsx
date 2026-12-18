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
  Mail,
  Copy,
  Lock,
  Upload,
  Download,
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
  const [sysCfg, setSysCfg] = useState({
    demo_mode: true,
    mcp_demo_key_enabled: true,
    email_provider: 'console',
    plant_name: '',
    plant_location: '',
    plant_shift: '',
  });
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'floor_supervisor' });
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [importEntity, setImportEntity] = useState<'style_orders' | 'raw_materials' | 'floor_lines'>('style_orders');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [resetConfirm, setResetConfirm] = useState('');
  const [importing, setImporting] = useState(false);

  async function load() {
    const [u, k, a, s, cfg] = await Promise.all([
      api.getUsers(),
      api.getApiKeys(),
      api.getAuditLogs(50),
      api.getSchedules(),
      api.getSystemConfig(),
    ]);
    setUsers(u.users);
    setApiKeys(k.api_keys);
    setAuditLogs(a.audit_logs);
    setSchedules(s.schedules);
    setSysCfg({
      demo_mode: cfg.demo_mode,
      mcp_demo_key_enabled: cfg.mcp_demo_key_enabled,
      email_provider: cfg.email_provider,
      plant_name: cfg.plant.name,
      plant_location: cfg.plant.location,
      plant_shift: cfg.plant.shift,
    });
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

  async function handleSaveSecurity(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.updateSystemSecurity({
        demo_mode: sysCfg.demo_mode,
        mcp_demo_key_enabled: sysCfg.mcp_demo_key_enabled,
        plant_name: sysCfg.plant_name,
        plant_location: sysCfg.plant_location,
        plant_shift: sysCfg.plant_shift,
      });
      setNotice(
        `Security & plant identity saved (${sysCfg.demo_mode ? 'Demo Mode' : 'Production Mode'}, Default MCP key ${sysCfg.mcp_demo_key_enabled ? 'active' : 'revoked'}).`
      );
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteForm.email.trim() || !inviteForm.name.trim()) return;
    setError(null);
    try {
      const res = await api.inviteTeamMember(inviteForm);
      setLatestInviteUrl(res.invite_url);
      setNotice(`Invite created for ${res.email} (${res.role}) via ${String(res.email_delivery.provider || 'link')}.`);
      setInviteForm({ name: '', email: '', role: 'floor_supervisor' });
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const res = await api.importMasterCsv(importEntity, file, replaceExisting);
      const errSuffix = res.errors.length > 0 ? ` (${res.errors[0]})` : '';
      setNotice(`Imported ${res.imported} row(s) into ${res.entity} · skipped ${res.skipped}${errSuffix}`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  async function handleResetDemo(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.resetDemoData(resetConfirm);
      setNotice(res.message);
      setResetConfirm('');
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Governance &amp; Security
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Production mode hardening, mill team invites, scoped MCP keys, shift schedules, and audit logs
          </p>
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

      {/* Step 1: Production Hardening & Mill Team Invites */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleSaveSecurity}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs xl:col-span-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Production Mode &amp; Plant Identity</h2>
            </div>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                sysCfg.demo_mode ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {sysCfg.demo_mode ? 'Demo Mode' : 'Production Hardened'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="font-medium text-slate-600">Mill / Plant Name</span>
              <input
                value={sysCfg.plant_name}
                onChange={(e) => setSysCfg({ ...sysCfg, plant_name: e.target.value })}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              />
            </label>
            <label>
              <span className="font-medium text-slate-600">Location</span>
              <input
                value={sysCfg.plant_location}
                onChange={(e) => setSysCfg({ ...sysCfg, plant_location: e.target.value })}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              />
            </label>
            <label>
              <span className="font-medium text-slate-600">Active Shift Label</span>
              <input
                value={sysCfg.plant_shift}
                onChange={(e) => setSysCfg({ ...sysCfg, plant_shift: e.target.value })}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              />
            </label>
          </div>
          <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
            <label className="flex items-center justify-between gap-3">
              <span className="text-slate-700">Hide demo role quick-login buttons (Production Mode)</span>
              <input
                type="checkbox"
                checked={!sysCfg.demo_mode}
                onChange={(e) => setSysCfg({ ...sysCfg, demo_mode: !e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-slate-700">Revoke default public demo MCP key</span>
              <input
                type="checkbox"
                checked={!sysCfg.mcp_demo_key_enabled}
                onChange={(e) => setSysCfg({ ...sysCfg, mcp_demo_key_enabled: !e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50"
          >
            Save Security &amp; Plant Config
          </button>
        </form>

        <form
          onSubmit={handleInvite}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs xl:col-span-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Invite Mill Team Member</h2>
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
              mailer: {sysCfg.email_provider}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <label>
              <span className="font-medium text-slate-600">Full Name</span>
              <input
                required
                value={inviteForm.name}
                onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                placeholder="e.g., Ramesh Solanki"
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              />
            </label>
            <label>
              <span className="font-medium text-slate-600">Role (RBAC)</span>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900"
              >
                <option value="master_dyer">Master Dyer</option>
                <option value="qc_lead">QC Lead</option>
                <option value="floor_supervisor">Floor Supervisor</option>
                <option value="merchandiser">Merchandiser</option>
                <option value="owner">Plant Owner</option>
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="font-medium text-slate-600">Work Email</span>
              <input
                type="email"
                required
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                placeholder="ramesh@yourmill.com"
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              />
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Send 48h Invite Link
          </button>
          {latestInviteUrl && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900">
              <span className="truncate font-mono">{latestInviteUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(latestInviteUrl);
                  setNotice('Invite link copied — paste into WhatsApp or email.');
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 font-medium text-emerald-800 hover:bg-emerald-50"
              >
                <Copy className="h-3 w-3" /> Copy
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Step 2: Mill Master Data Onboarding & CSV Bulk Import */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Mill Master Data Onboarding (CSV / Excel Export)</h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['style_orders', 'raw_materials', 'floor_lines'] as const).map((tpl) => (
                <a
                  key={tpl}
                  href={`/api/v1/onboarding/template/${tpl}.csv`}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3 text-slate-500" />
                  {tpl.replace('_', ' ')} template
                </a>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={importEntity}
              onChange={(e) => setImportEntity(e.target.value as 'style_orders' | 'raw_materials' | 'floor_lines')}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-800"
            >
              <option value="style_orders">Style Orders (Buyer POs &amp; TNA)</option>
              <option value="raw_materials">Raw Materials &amp; Fabric Cover</option>
              <option value="floor_lines">Shop-Floor Lines &amp; Machines</option>
            </select>
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Replace existing rows (Owner only)
            </label>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 font-medium text-slate-800 transition hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5 text-slate-500" />
              {importing ? 'Importing…' : 'Upload .CSV File'}
              <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} disabled={importing} className="hidden" />
            </label>
          </div>
        </div>

        <form
          onSubmit={handleResetDemo}
          className="space-y-3 rounded-2xl border border-rose-200/80 bg-white p-5 shadow-2xs xl:col-span-4"
        >
          <div className="text-sm font-semibold text-slate-900">Clear Sample Demo Data</div>
          <p className="text-xs text-slate-500">
            Removes sample orders, dye batches, rolls, and lines before live mill go-live. Preserves users, API keys, and audit logs.
          </p>
          <div className="flex gap-2">
            <input
              value={resetConfirm}
              onChange={(e) => setResetConfirm(e.target.value)}
              placeholder="Type CLEAR_DEMO_DATA"
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900"
            />
            <button
              type="submit"
              disabled={resetConfirm.trim() !== 'CLEAR_DEMO_DATA'}
              className="h-9 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </form>
      </div>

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
