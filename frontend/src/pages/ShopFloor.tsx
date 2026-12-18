import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Plus, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { DefectPareto, FloorLine } from '../types';
import { PageTabs } from '../components/PageTabs';

export function ShopFloor({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [data, setData] = useState<{
    summary: any;
    lines: FloorLine[];
    defect_pareto: DefectPareto[];
    wip_by_stage: Array<{ stage: string; pieces: number }>;
    dhu_trend: Array<{ day: string; dhu: number; target: number }>;
  } | null>(null);
  const [kindFilter, setKindFilter] = useState('All');
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [tab, setTab] = useState<'lines' | 'charts' | 'pareto' | 'all'>('lines');
  const [defectForm, setDefectForm] = useState({
    line_id: 'L-S2',
    defect_type: 'Seam leakage (tape lift)',
    count: 3,
  });

  async function load() {
    setData(await api.getFloor());
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRebalance(lineId: string) {
    setBusyLine(lineId);
    try {
      await api.rebalanceLine(lineId);
      await load();
      onGlobalRefresh();
    } finally {
      setBusyLine(null);
    }
  }

  async function handleLogDefect(e: React.FormEvent) {
    e.preventDefault();
    await api.logDefect(defectForm.line_id, defectForm.defect_type, defectForm.count);
    setLogOpen(false);
    await load();
    onGlobalRefresh();
  }

  if (!data) return <div className="p-8 text-sm text-slate-500">Loading Shop Floor…</div>;

  const filteredLines =
    kindFilter === 'All' ? data.lines : data.lines.filter((l) => l.kind === kindFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Shop-Floor Efficiency &amp; Inline DHU Quality Control
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Hourly Line Efficiency, WIP &amp; Defect Pareto Root-Cause AI
          </h1>
        </div>
        <button
          onClick={() => setLogOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" /> Log Inline Defect
        </button>
      </div>

      {logOpen && (
        <form
          onSubmit={handleLogDefect}
          className="grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:grid-cols-4"
        >
          <select
            value={defectForm.line_id}
            onChange={(e) => setDefectForm({ ...defectForm, line_id: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            {data.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <select
            value={defectForm.defect_type}
            onChange={(e) => setDefectForm({ ...defectForm, defect_type: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            {data.defect_pareto.map((d) => (
              <option key={d.defect_type} value={d.defect_type}>
                {d.defect_type}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            value={defectForm.count}
            onChange={(e) => setDefectForm({ ...defectForm, count: Number(e.target.value) })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Save Rejection
          </button>
        </form>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Avg Line Efficiency</div>
          <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
            {data.summary.avg_efficiency_pct}%
          </div>
          <div className="text-xs text-slate-400">Target 86%</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pieces Produced Today</div>
          <div className="mt-1 font-mono text-3xl font-bold text-blue-700">
            {data.summary.pieces_today.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Inline / End-Line DHU</div>
          <div className="mt-1 font-mono text-3xl font-bold text-amber-600">
            {data.summary.avg_dhu_pct}%
          </div>
          <div className="text-xs text-slate-400">Target ≤ 2.5%</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pieces in WIP</div>
          <div className="mt-1 font-mono text-3xl font-bold text-slate-900">
            {data.summary.total_wip.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <PageTabs
        ariaLabel="Shop floor views"
        active={tab}
        onChange={(id) => setTab(id as 'lines' | 'charts' | 'pareto' | 'all')}
        tabs={[
          { id: 'lines', label: `Lines & Machines (${data.lines.length})` },
          { id: 'charts', label: 'Efficiency & DHU Charts' },
          { id: 'pareto', label: 'Defect Pareto & AI Root Cause' },
          { id: 'all', label: 'Show All' },
        ]}
      />

      {(tab === 'charts' || tab === 'all') && (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Efficiency by Line vs Target</h3>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.lines} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" width={135} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="efficiency_pct" name="Today %" fill="#1D4ED8" radius={[0, 4, 4, 0]} />
                <Bar dataKey="target_pct" name="Target %" fill="#0D9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">14-Day Rejection / DHU Trend</h3>
          <p className="text-xs text-slate-500">Target ceiling 2.5% DHU</p>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.dhu_trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={2.5} stroke="#0D9488" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="dhu"
                  name="DHU %"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      )}

      {/* Defect Pareto with AI Root Cause */}
      {(tab === 'pareto' || tab === 'all') && (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            What Is Getting Rejected — Defect Pareto &amp; AI Root Cause
          </h2>
        </div>
        <div className="space-y-2.5">
          {data.defect_pareto.map((d) => {
            const max = data.defect_pareto[0]?.count || 1;
            const pct = Math.round((d.count / max) * 100);
            return (
              <div key={d.defect_type} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {d.defect_type}{' '}
                    <span className="ml-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-normal text-slate-500 ring-1 ring-slate-200">
                      {d.stage}
                    </span>
                  </span>
                  <span className="font-mono font-bold text-blue-700">{d.count} pcs</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 text-[11px] text-slate-600">
                  <strong className="text-teal-700">AI Root Cause:</strong> {d.ai_root_cause}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Lines & Machines Table */}
      {(tab === 'lines' || tab === 'all') && (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Lines &amp; Machines</h2>
          <div className="flex items-center gap-1.5">
            {['All', 'Yarn', 'Knit', 'Stitch', 'Finish'].map((k) => (
              <button
                key={k}
                onClick={() => setKindFilter(k)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                  kindFilter === k
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="pb-2">Line</th>
                <th className="pb-2">Type</th>
                <th className="pb-2">Supervisor</th>
                <th className="pb-2">Running Style</th>
                <th className="pb-2">Eff %</th>
                <th className="pb-2">DHU %</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">AI Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLines.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 font-semibold text-slate-900">{l.name}</td>
                  <td className="py-2.5 text-slate-500">{l.kind}</td>
                  <td className="py-2.5 text-slate-700">
                    {l.supervisor} ({l.operators} ops)
                  </td>
                  <td className="py-2.5 text-slate-700">{l.running_style}</td>
                  <td className="py-2.5 font-mono font-semibold text-slate-900">
                    {l.efficiency_pct}%
                  </td>
                  <td
                    className={`py-2.5 font-mono font-semibold ${
                      l.dhu_pct > 2.5 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {l.dhu_pct}%
                  </td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        l.status === 'Running'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      disabled={busyLine === l.id}
                      onClick={() => handleRebalance(l.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {busyLine === l.id ? 'Balancing…' : 'AI Rebalance'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
}
