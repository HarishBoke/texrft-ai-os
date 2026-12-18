import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Droplets, FlaskConical, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';
import { Upload } from 'lucide-react';
import { api, formatInr } from '../api/client';
import type { DyeBatch, ShadePrediction } from '../types';
import { PageTabs } from '../components/PageTabs';

export function DyeHouseRft({
  onGlobalRefresh,
  onRequireAuth,
}: {
  onGlobalRefresh: () => void;
  onRequireAuth?: () => void;
}) {
  const [batches, setBatches] = useState<DyeBatch[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [journey, setJourney] = useState<Array<{ phase: string; rft: number }>>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'batches' | 'simulator' | 'all'>('batches');

  // Simulator state
  const [sim, setSim] = useState({
    substrate: 'Poly-Cotton 65/35 Fleece',
    dye_class: 'Reactive',
    target_l: 22.4,
    target_a: 2.1,
    target_b: -18.6,
    actual_l: 24.1,
    actual_a: 2.8,
    actual_b: -17.1,
    bath_ph: 10.2,
    bath_temp_c: 62.5,
    liquor_ratio: 8.2,
    batch_weight_kg: 520,
  });
  const [prediction, setPrediction] = useState<ShadePrediction | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  async function load() {
    const res = await api.getDyeBatches();
    setBatches(res.batches);
    setSummary(res.summary);
    setJourney(res.rft_journey);
  }

  useEffect(() => {
    load();
    runSimulation(sim);
  }, []);

  async function runSimulation(payload = sim) {
    setSimLoading(true);
    try {
      const pred = await api.predictShade(payload);
      setPrediction(pred);
    } finally {
      setSimLoading(false);
    }
  }

  function loadBatchIntoSim(b: DyeBatch) {
    const next = {
      substrate: b.substrate,
      dye_class: b.dye_class,
      target_l: b.target_l,
      target_a: b.target_a,
      target_b: b.target_b,
      actual_l: b.actual_l,
      actual_a: b.actual_a,
      actual_b: b.actual_b,
      bath_ph: b.bath_ph,
      bath_temp_c: b.bath_temp_c,
      liquor_ratio: b.liquor_ratio,
      batch_weight_kg: b.batch_weight_kg,
    };
    setSim(next);
    runSimulation(next);
    setTab('simulator');
  }

  async function handleApplyCorrection(batchId: string) {
    setBusyId(batchId);
    setErrMsg(null);
    try {
      await api.applyDyeCorrection(batchId);
      await load();
      onGlobalRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrMsg(msg);
      if (msg.toLowerCase().includes('authentication required') && onRequireAuth) onRequireAuth();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSpectroFile(file: File) {
    setErrMsg(null);
    setUploadMsg(null);
    try {
      const res = await api.uploadSpectro(file);
      setUploadMsg(`Ingested ${res.ingested_count} batch(es) from ${file.name} via CIELAB CMC(2:1) parser.`);
      await load();
      onGlobalRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrMsg(msg);
      if (msg.toLowerCase().includes('authentication required') && onRequireAuth) onRequireAuth();
    }
  }

  function triggerSampleQtx() {
    const sample = `[STANDARD]\nBATCH_ID=DB-${Math.floor(5000 + Math.random() * 900)}\nSTYLE_CODE=SW-12\nMACHINE=Datacolor Jet J-06\nSUBSTRATE=Cotton 100% 30s Combed\nDYE_CLASS=Reactive\nSTD_NAME=Royal Indigo QTX\nSTD_L=26.8\nSTD_A=3.1\nSTD_B=-20.4\n[BATCH]\nBAT_L=28.6\nBAT_A=3.9\nBAT_B=-18.8\nBATH_PH=10.2\nBATH_TEMP=62.0\nLIQUOR_RATIO=8.1\nWEIGHT_KG=460\n`;
    const file = new File([sample], 'datacolor_live_export.qtx', { type: 'text/plain' });
    handleSpectroFile(file);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Lab-to-Bulk Dyeing &amp; Shade Matching RFT
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            CIELAB ΔE Spectral Control &amp; Kubelka-Munk Corrective Dosing
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Moving from 70% to 95% Dyeing RFT cuts total dye-house cost by 44%, reclaims 30% machine
            capacity, and saves 3,200 L of water per prevented rework batch.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5 text-blue-700" />
            Upload .QTX / .CSV
            <input
              type="file"
              accept=".qtx,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSpectroFile(f);
              }}
            />
          </label>
          <button
            onClick={triggerSampleQtx}
            className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Import Sample .QTX
          </button>
        </div>
      </div>

      {uploadMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {uploadMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {errMsg}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Dye-House RFT Rate</div>
            <div className="mt-1.5 font-mono text-3xl font-bold text-blue-700">
              {summary.dye_rft_pct}%
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {summary.rft_pass_count} of {summary.total_batches} active batches within ΔE ≤ 0.85
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Mean Batch ΔE CMC(2:1)</div>
            <div className="mt-1.5 font-mono text-3xl font-bold text-slate-900">
              {summary.avg_delta_e}
            </div>
            <div className="mt-1 text-xs text-slate-500">Buyer tolerance threshold ≤ 0.85</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Water Saved (Zero Re-Dye)</div>
            <div className="mt-1.5 font-mono text-3xl font-bold text-teal-700">
              {(summary.water_saved_liters / 1000).toFixed(1)} KL
            </div>
            <div className="mt-1 text-xs text-slate-500">3,200 L saved per first-pass batch</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Rework Cost Avoided</div>
            <div className="mt-1.5 font-mono text-3xl font-bold text-emerald-700">
              {formatInr(summary.cost_saved_inr)}
            </div>
            <div className="mt-1 text-xs text-slate-500">Dyes, steam, effluent &amp; machine time</div>
          </div>
        </div>
      )}

      {/* Active Dye Batches Table */}
      <PageTabs
        ariaLabel="Dye-House views"
        active={tab}
        onChange={(id) => setTab(id as 'batches' | 'simulator' | 'all')}
        tabs={[
          { id: 'batches', label: `Live Dye Batches (${batches.length})` },
          { id: 'simulator', label: 'AI Shade Simulator & RFT Curve' },
          { id: 'all', label: 'Show All' },
        ]}
      />

      {(tab === 'batches' || tab === 'all') && (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Live Jet Dyeing Telemetry</h2>
            <p className="text-xs text-slate-500">
              Click any batch to load its CIELAB coordinates into the Kubelka-Munk simulator below
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="pb-2.5 pr-3">Batch &amp; Style</th>
                <th className="pb-2.5 pr-3">Shade Swatch</th>
                <th className="pb-2.5 pr-3">Machine &amp; Class</th>
                <th className="pb-2.5 pr-3">ΔE CMC</th>
                <th className="pb-2.5 pr-3">Bath pH · Temp · LR</th>
                <th className="pb-2.5 pr-3">Status</th>
                <th className="pb-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => loadBatchIntoSim(b)}
                  className="cursor-pointer transition hover:bg-slate-50"
                >
                  <td className="py-3 pr-3">
                    <div className="font-mono font-semibold text-blue-700">{b.id}</div>
                    <div className="text-slate-500">
                      {b.style_code} · {b.batch_weight_kg} kg
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="flex overflow-hidden rounded-md ring-1 ring-slate-200">
                        <span
                          className="h-6 w-5"
                          style={{ backgroundColor: b.target_hex }}
                          title="Target Lab Standard"
                        />
                        <span
                          className="h-6 w-5"
                          style={{ backgroundColor: b.actual_hex }}
                          title="Actual Bulk Sample"
                        />
                      </div>
                      <div>
                        <div className="font-medium text-slate-900">{b.shade_name}</div>
                        <div className="text-[11px] text-slate-400">{b.substrate}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-800">{b.machine}</div>
                    <div className="text-[11px] text-slate-500">{b.dye_class}</div>
                  </td>
                  <td className="py-3 pr-3 font-mono font-bold tabular-nums">
                    <span
                      className={
                        b.delta_e <= 0.85
                          ? 'text-emerald-700'
                          : b.delta_e <= 2.0
                            ? 'text-amber-600'
                            : 'text-rose-600'
                      }
                    >
                      {b.delta_e.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-3 pr-3 font-mono text-[11px] tabular-nums text-slate-700">
                    pH {b.bath_ph} · {b.bath_temp_c}°C · 1:{b.liquor_ratio}
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        b.rft_status === 'PASS'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {b.rft_status === 'PASS' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {b.rft_status === 'PASS' ? 'RFT Pass' : 'Corrective Dose'}
                    </span>
                  </td>
                  <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {b.rft_status !== 'PASS' ? (
                      <button
                        disabled={busyId === b.id}
                        onClick={() => handleApplyCorrection(b.id)}
                        className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
                      >
                        {busyId === b.id ? 'Dosing…' : 'Apply AI Dose'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Released</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Kubelka-Munk Simulator + RFT Journey Chart */}
      {(tab === 'simulator' || tab === 'all') && (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Kubelka-Munk + ML Shade Correction Simulator
              </h2>
            </div>
            <button
              onClick={() => runSimulation(sim)}
              disabled={simLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {simLoading ? 'Computing…' : 'Recalculate Dose'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Target L*', 'target_l'],
              ['Target a*', 'target_a'],
              ['Target b*', 'target_b'],
              ['Batch kg', 'batch_weight_kg'],
              ['Actual L*', 'actual_l'],
              ['Actual a*', 'actual_a'],
              ['Actual b*', 'actual_b'],
              ['Bath pH', 'bath_ph'],
            ].map(([label, key]) => (
              <label key={key} className="block">
                <span className="text-[11px] font-medium text-slate-500">{label}</span>
                <input
                  type="number"
                  step="0.1"
                  value={(sim as any)[key]}
                  onChange={(e) => setSim({ ...sim, [key]: parseFloat(e.target.value) || 0 })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            ))}
          </div>

          {prediction && (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-4">
                  <div>
                    <div className="text-[11px] text-slate-500">Current ΔE CMC(2:1)</div>
                    <div className="font-mono text-xl font-bold text-slate-900">
                      {prediction.delta_e_cmc}
                    </div>
                  </div>
                  <div className="text-slate-300">→</div>
                  <div>
                    <div className="text-[11px] text-slate-500">Post-Correction ΔE</div>
                    <div className="font-mono text-xl font-bold text-emerald-700">
                      {prediction.predicted_post_correction_delta_e}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-700">
                    <Droplets className="mr-1 inline h-3.5 w-3.5" />
                    Saves {prediction.water_saved_liters.toLocaleString('en-IN')} L
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                    Saves {formatInr(prediction.cost_saved_inr)}
                  </span>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Prescribed Corrective Dosing
                </div>
                {prediction.dosing_recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="flex flex-col justify-between gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{rec.component}</span>
                      <span className="ml-2 text-slate-500">{rec.reason}</span>
                    </div>
                    <span className="font-mono font-semibold text-blue-700">{rec.adjustment}</span>
                  </div>
                ))}
              </div>

              {prediction.process_warnings.length > 0 && (
                <div className="mt-3 space-y-1">
                  {prediction.process_warnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-1.5 text-xs font-medium text-amber-700"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {w}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900">12-Week RFT Progression</h3>
          <p className="mb-4 text-xs text-slate-500">
            Four-pillar ramp from 72% baseline to 95% AI closed-loop dyeing
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={journey}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="phase" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="rft"
                  stroke="#1D4ED8"
                  strokeWidth={2}
                  fill="#DBEAFE"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <strong>Key Lever:</strong> Automated dye dispensing eliminates weighing errors behind
            ~40% of shade mismatches; real-time pH &amp; temperature loops close the remaining gap.
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
