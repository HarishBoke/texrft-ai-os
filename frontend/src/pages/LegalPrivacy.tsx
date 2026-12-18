import { useEffect, useState } from 'react';
import { ShieldCheck, FileText, Download, Scale } from 'lucide-react';
import { api } from '../api/client';
import { PageTabs } from '../components/PageTabs';

export function LegalPrivacy({ onRequireAuth }: { onRequireAuth: () => void }) {
  const [tab, setTab] = useState<'privacy' | 'terms' | 'dpdp'>('privacy');
  const [meta, setMeta] = useState<{
    effective_date: string;
    jurisdiction: string;
    plant_name: string;
    grievance_officer_email: string;
    retention_schedule: Array<{ category: string; retention: string; legal_basis: string }>;
    sub_processors: Array<{ name: string; purpose: string; region: string }>;
  } | null>(null);

  const [reqType, setReqType] = useState<'export' | 'correction' | 'erasure' | 'grievance'>('export');
  const [details, setDetails] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportJson, setExportJson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getLegalDocuments().then(setMeta).catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.submitDpdpRequest(reqType, details);
      setNotice(`${res.message} (Ref: ${res.ticket_id})`);
      setDetails('');
      if (res.exported_data) {
        setExportJson(JSON.stringify(res.exported_data, null, 2));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      if (msg.toLowerCase().includes('authentication required')) onRequireAuth();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Legal, Privacy &amp; DPDP Compliance
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {meta?.jurisdiction ?? 'India (DPDP Act, 2023 & DPDP Rules, 2025)'} · Effective{' '}
            {meta?.effective_date ?? '2026-01-01'}
          </p>
        </div>
        <PageTabs
          ariaLabel="Legal and DPDP sections"
          active={tab}
          onChange={(id) => setTab(id as 'privacy' | 'terms' | 'dpdp')}
          tabs={[
            { id: 'privacy', label: 'Privacy & DPDP Notice' },
            { id: 'terms', label: 'Terms of Service' },
            { id: 'dpdp', label: 'Data Rights & Retention' },
          ]}
        />
      </div>

      {tab === 'privacy' && (
        <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 text-sm leading-relaxed text-slate-700 shadow-2xs">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Privacy &amp; Digital Personal Data Protection (DPDP) Notice
          </div>
          <p>
            <strong>TexRFT AI</strong> operates as an industrial Right-First-Time (RFT) quality platform for{' '}
            <strong>{meta?.plant_name ?? 'your textile mill'}</strong>. Under India&apos;s{' '}
            <strong>Digital Personal Data Protection (DPDP) Act, 2023</strong> and <strong>DPDP Rules, 2025</strong>,
            the deploying mill organization acts as the <em>Data Fiduciary</em> for employee and shift-supervisor data.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
              <div className="text-xs font-semibold text-slate-900">1. Personal Data Collected (Minimal)</div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                <li>Staff name, work email, assigned RBAC role, and bcrypt-hashed password.</li>
                <li>Shift quality sign-offs and compliance audit logs (who approved a dye batch, roll grade, or PO).</li>
                <li><strong>No consumer PII, no Aadhaar, and no biometric data</strong> is collected or processed.</li>
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
              <div className="text-xs font-semibold text-slate-900">2. Purpose Limitation &amp; Security</div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                <li>Used strictly for authenticated mill operations, role-based access control, and buyer AQL traceability.</li>
                <li>Protected via TLS encryption in transit, bcrypt password hashing, SHA-256 hashed invite/reset tokens, and scoped API keys.</li>
                <li>Zero third-party ad tracking or cross-mill data sharing.</li>
              </ul>
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-slate-900">3. Authorized Sub-Processors</div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                  <tr>
                    <th className="pb-2">Processor</th>
                    <th className="pb-2">Purpose</th>
                    <th className="pb-2">Region</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(meta?.sub_processors ?? []).map((sp) => (
                    <tr key={sp.name}>
                      <td className="py-2.5 font-medium text-slate-900">{sp.name}</td>
                      <td className="py-2.5 text-slate-600">{sp.purpose}</td>
                      <td className="py-2.5 text-slate-500">{sp.region}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <strong>Grievance Redressal (DPDP Section 13):</strong> Contact the Data Fiduciary Grievance Officer at{' '}
            <span className="font-mono font-semibold text-slate-900">
              {meta?.grievance_officer_email ?? 'privacy@texrft.local'}
            </span>{' '}
            or submit a tracked request under the <strong>Data Rights &amp; Retention</strong> tab.
          </div>
        </section>
      )}

      {tab === 'terms' && (
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 text-sm leading-relaxed text-slate-700 shadow-2xs">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <FileText className="h-4 w-4 text-slate-700" />
            Terms of Service (B2B Mill &amp; SaaS Use)
          </div>
          <div className="space-y-3 text-xs leading-relaxed text-slate-600">
            <p>
              <strong className="text-slate-900">1. Scope &amp; Ownership of Mill Data:</strong> All style orders,
              dye recipes, `.QTX` spectrophotometer curves, 4-point vision grades, and telemetry uploaded by your mill
              remain 100% the exclusive intellectual property of your organization.
            </p>
            <p>
              <strong className="text-slate-900">2. Human-in-the-Loop AI Advisory:</strong> Kubelka-Munk shade
              corrections, AQL 2.5 pass probabilities, and AI skill outputs are decision-support recommendations.
              Qualified mill personnel (Master Dyer, QC Lead, Plant Owner) retain final operational sign-off before
              chemical dosing, cutting release, or buyer dispatch.
            </p>
            <p>
              <strong className="text-slate-900">3. Security &amp; Acceptable Use:</strong> Plant Owners are
              responsible for enabling Production Mode, revoking default demo API keys before live shift use, and
              deactivating departed staff accounts.
            </p>
            <p>
              <strong className="text-slate-900">4. Subscriptions &amp; AI Credits:</strong> Self-hosted open-source
              deployments incur no software license fee. Managed SaaS plans and AI credit packs billed via Stripe or
              Cashfree renew according to the active plan selected in <code>/billing</code>.
            </p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
            <Scale className="mr-1.5 inline h-3.5 w-3.5" />
            <strong>Advisory Notice:</strong> These templates are structured for India DPDP Act 2023 alignment and
            industrial B2B SaaS readiness; have your legal counsel review and customize entity details before commercial
            launch.
          </div>
        </section>
      )}

      {tab === 'dpdp' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs xl:col-span-7">
            <h2 className="text-sm font-semibold text-slate-900">Data Retention &amp; Erasure Schedule</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                  <tr>
                    <th className="pb-2">Data Category</th>
                    <th className="pb-2">Retention Period</th>
                    <th className="pb-2">Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(meta?.retention_schedule ?? []).map((row) => (
                    <tr key={row.category}>
                      <td className="py-2.5 font-medium text-slate-900">{row.category}</td>
                      <td className="py-2.5 text-slate-600">{row.retention}</td>
                      <td className="py-2.5 text-slate-500">{row.legal_basis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs xl:col-span-5"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Exercise DPDP Data Principal Rights</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Sign in to export your personal profile/audit JSON immediately or log a tracked correction/erasure
                request.
              </p>
            </div>
            {notice && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {notice}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}
            <label className="block text-xs">
              <span className="font-medium text-slate-700">Request Type</span>
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as 'export' | 'correction' | 'erasure' | 'grievance')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-slate-900"
              >
                <option value="export">Right to Access — Export My Personal Data (Instant JSON)</option>
                <option value="correction">Right to Correction — Update Profile Details</option>
                <option value="erasure">Right to Erasure — Request Account Deletion</option>
                <option value="grievance">Grievance Redressal — Contact Privacy Officer</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-slate-700">Notes (optional)</span>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe any correction, erasure, or privacy query…"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-slate-900"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              {busy ? 'Submitting…' : reqType === 'export' ? 'Generate My Data Export' : 'Submit DPDP Request'}
            </button>
            {exportJson && (
              <pre className="max-h-52 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-200">
                {exportJson}
              </pre>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
