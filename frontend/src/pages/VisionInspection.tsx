import { useEffect, useState } from 'react';
import { Eye, ShieldAlert, CheckCircle2, ScanLine } from 'lucide-react';
import { api } from '../api/client';
import type { FabricRoll } from '../types';
import { PageTabs } from '../components/PageTabs';

export function VisionInspection({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [rolls, setRolls] = useState<FabricRoll[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'rolls' | 'scan' | 'all'>('rolls');

  const [form, setForm] = useState({
    roll_code: 'RL-26-8849',
    style_code: 'WC-31',
    fabric_name: 'Micro-Peach 115 GSM',
    supplier: 'Pandesara Weavers',
    length_yd: 140,
    width_in: 58,
    gsm_target: 115,
    gsm_actual: 114.5,
    holes: 0,
    slubs: 2,
    oil_stains: 1,
    barre: 0,
    shade_drift: 0,
  });

  async function load() {
    const res = await api.getVisionRolls();
    setRolls(res.rolls);
    setSummary(res.summary);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleScan(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.scanRoll({
        roll_code: form.roll_code,
        style_code: form.style_code,
        fabric_name: form.fabric_name,
        supplier: form.supplier,
        length_yd: form.length_yd,
        width_in: form.width_in,
        gsm_target: form.gsm_target,
        gsm_actual: form.gsm_actual,
        defects: {
          holes: form.holes,
          slubs: form.slubs,
          oil_stains: form.oil_stains,
          barre: form.barre,
          shade_drift: form.shade_drift,
        },
      });
      setForm((prev) => ({
        ...prev,
        roll_code: `RL-26-${Math.floor(8850 + Math.random() * 140)}`,
      }));
      await load();
      onGlobalRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDecision(id: string, decision: 'Released' | 'Quarantined') {
    await api.decideRoll(id, decision);
    await load();
    onGlobalRefresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
          4-Point Vision AI Fabric &amp; Yarn Inspection
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Stop Fabric Defects Before the Cutting Table (ASTM D5430)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Inline computer vision classifies holes, slubs, oil stains, barre, and shade drift per
          roll — auto-quarantining rolls above 24 pts / 100 sq.yd and feeding shrinkage % to CAD
          markers.
        </p>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Rolls Inspected</div>
            <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
              {summary.total_rolls}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Pre-Cut Pass Rate</div>
            <div className="mt-1 font-mono text-3xl font-bold text-emerald-700">
              {summary.pass_rate_pct}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Held / Quarantined</div>
            <div className="mt-1 font-mono text-3xl font-bold text-rose-600">
              {summary.blocked_count}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Avg Points / 100 sq.yd</div>
            <div className="mt-1 font-mono text-3xl font-bold text-blue-700">
              {summary.avg_points}
            </div>
          </div>
        </div>
      )}

      <PageTabs
        ariaLabel="4-Point Vision views"
        active={tab}
        onChange={(id) => setTab(id as 'rolls' | 'scan' | 'all')}
        tabs={[
          { id: 'rolls', label: `Inspected Fabric Rolls (${rolls.length})` },
          { id: 'scan', label: 'Scan New Roll (AI 4-Point)' },
          { id: 'all', label: 'Show All' },
        ]}
      />

      <div className={tab === 'all' ? 'grid grid-cols-1 gap-6 xl:grid-cols-12' : ''}>
        {/* Roll Grading Table */}
        {(tab === 'rolls' || tab === 'all') && (
        <div className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-xs ${tab === 'all' ? 'xl:col-span-8' : ''}`}>
          <div className="mb-4 flex items-center gap-2">
            <Eye className="h-4 w-4 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Inspected Fabric Rolls</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="pb-2.5 pr-3">Roll &amp; Style</th>
                  <th className="pb-2.5 pr-3">Fabric &amp; Supplier</th>
                  <th className="pb-2.5 pr-3">GSM / Shrink</th>
                  <th className="pb-2.5 pr-3">4-Pt Score</th>
                  <th className="pb-2.5 pr-3">Defects</th>
                  <th className="pb-2.5 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rolls.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-3">
                      <div className="font-mono font-semibold text-blue-700">{r.roll_code}</div>
                      <div className="text-slate-500">
                        {r.style_code} · {r.length_yd} yd
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900">{r.fabric_name}</div>
                      <div className="text-[11px] text-slate-500">{r.supplier}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-700">
                      {r.gsm_actual}/{r.gsm_target} GSM
                      <div className="text-slate-400">Shrink {r.shrinkage_pct}%</div>
                    </td>
                    <td className="py-3 pr-3">
                      <div
                        className={`font-mono font-bold ${
                          r.points_per_100_sqyd <= 24
                            ? 'text-emerald-700'
                            : r.points_per_100_sqyd <= 30
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {r.points_per_100_sqyd} pts
                      </div>
                      <div className="text-[11px] text-slate-500">{r.grade}</div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(r.defects)
                          .filter(([, v]) => v > 0)
                          .map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              {k.replace('_', ' ')}: {v}
                            </span>
                          ))}
                      </div>
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {r.decision === 'Released' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Released
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              <ShieldAlert className="h-3 w-3" /> {r.decision}
                            </span>
                            <button
                              onClick={() => handleDecision(r.id, 'Released')}
                              className="rounded border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              Release
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* Simulate Vision AI Scan */}
        {(tab === 'scan' || tab === 'all') && (
        <form
          onSubmit={handleScan}
          className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-xs ${tab === 'all' ? 'xl:col-span-4' : 'max-w-xl'}`}
        >
          <div className="mb-3 flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Simulate Vision Camera Scan</h2>
          </div>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="text-slate-500">Roll Code</span>
                <input
                  value={form.roll_code}
                  onChange={(e) => setForm({ ...form, roll_code: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label>
                <span className="text-slate-500">Style</span>
                <input
                  value={form.style_code}
                  onChange={(e) => setForm({ ...form, style_code: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-slate-500">Fabric Name</span>
              <input
                value={form.fabric_name}
                onChange={(e) => setForm({ ...form, fabric_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="text-slate-500">Length (yd)</span>
                <input
                  type="number"
                  value={form.length_yd}
                  onChange={(e) => setForm({ ...form, length_yd: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label>
                <span className="text-slate-500">Width (in)</span>
                <input
                  type="number"
                  value={form.width_in}
                  onChange={(e) => setForm({ ...form, width_in: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>
            <div className="border-t border-slate-100 pt-2">
              <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-400">
                Detected Defects (4-Point Weights)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['holes', 'slubs', 'oil_stains', 'barre', 'shade_drift'] as const).map((k) => (
                  <label key={k}>
                    <span className="text-[11px] capitalize text-slate-500">
                      {k.replace('_', ' ')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={form[k]}
                      onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono"
                    />
                  </label>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
            >
              {busy ? 'Grading Roll…' : 'Run 4-Point AI Grade & Persist'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
