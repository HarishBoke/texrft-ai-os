import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { PageTabs } from '../components/PageTabs';
import type { RawMaterial, StyleOrder } from '../types';

const SWATCH_COLORS = [
  'bg-teal-600',
  'bg-cyan-600',
  'bg-indigo-600',
  'bg-blue-600',
  'bg-amber-600',
  'bg-emerald-600',
];

export function TnaMaterials({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [orders, setOrders] = useState<StyleOrder[]>([]);
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'tna' | 'materials'>('all');

  async function load() {
    const res = await api.getTna();
    setOrders(res.style_orders);
    setMaterials(res.raw_materials);
  }

  useEffect(() => {
    load();
  }, []);

  async function act(orderId: string, action: 'complete_next' | 'replan') {
    setBusy(`${orderId}-${action}`);
    try {
      await api.updateMilestone(orderId, action);
      await load();
      onGlobalRefresh();
    } finally {
      setBusy(null);
    }
  }

  async function replanAllLate() {
    const late = orders.filter((o) => o.milestone_delay_days > 0);
    for (const o of late) {
      await act(o.id, 'replan');
    }
  }

  const overdueCount = orders.filter((o) => o.milestone_delay_days > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">TNA</h1>
          <p className="mt-1 text-sm text-slate-500">
            Time and action calendar: every style order, 9 milestones each, buyer dates and material cover
          </p>
        </div>
        <PageTabs
          ariaLabel="TNA views"
          active={tab}
          onChange={(id) => setTab(id as 'all' | 'tna' | 'materials')}
          tabs={[
            { id: 'all', label: 'All' },
            { id: 'tna', label: `TNA Calendar (${orders.length})` },
            { id: 'materials', label: `Material Cover (${materials.length})` },
          ]}
        />
      </div>

      {/* Visual Horizontal TNA Calendar */}
      {(tab === 'all' || tab === 'tna') && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-sm font-semibold text-slate-900">TNA calendar</h2>
              <span className="text-xs text-slate-500">
                {orders.length} style orders, {overdueCount} with an overdue milestone
              </span>
            </div>
            {overdueCount > 0 && (
              <button
                type="button"
                onClick={replanAllLate}
                disabled={busy !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5 text-slate-500" />
                Re-plan all late
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="grid grid-cols-12 border-b border-slate-100 pb-2 text-[11px] font-medium text-slate-400">
                <div className="col-span-3">Style and buyer</div>
                <div className="col-span-6 grid grid-cols-9 text-center">
                  {['PO', 'Fabric', 'Lab Dip', 'Cut', 'Stitch', 'Finish', 'QC', 'Pack', 'Ship'].map((m) => (
                    <span key={m}>{m}</span>
                  ))}
                </div>
                <div className="col-span-3 text-right">Projected</div>
              </div>

              <div className="divide-y divide-slate-100">
                {orders.map((o, idx) => {
                  const doneCount = o.milestones.filter((m) => m.status === 'done').length;
                  const overdueMs = o.milestones.find((m) => m.status === 'overdue');
                  const donePct = Math.round((doneCount / Math.max(o.milestones.length, 1)) * 100);
                  const isShipped = o.next_milestone === 'Dispatched';
                  const swatch = SWATCH_COLORS[idx % SWATCH_COLORS.length];

                  return (
                    <div key={o.id} className="grid grid-cols-12 items-center gap-3 py-3.5">
                      <div className="col-span-3 flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold text-white ${swatch}`}
                        >
                          {o.style_code.slice(0, 2)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-slate-900">
                            {o.style_name.startsWith(o.style_code) ? o.style_name : `${o.style_code} ${o.style_name}`}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {o.buyer} · {o.order_qty.toLocaleString('en-IN')} pcs · {o.ex_factory_date}
                          </div>
                        </div>
                      </div>

                      {/* Horizontal 9-milestone track */}
                      <div className="col-span-6 px-2">
                        <div className="mb-1 text-center text-[11px] font-medium">
                          {overdueMs ? (
                            <span className="text-rose-600">
                              {overdueMs.name} {o.milestone_delay_days}d late
                            </span>
                          ) : isShipped ? (
                            <span className="text-emerald-700">Dispatched</span>
                          ) : (
                            <span className="text-slate-600">{o.next_milestone} next</span>
                          )}
                        </div>
                        <div className="relative flex h-5 items-center">
                          <div className="h-[2px] w-full rounded-full bg-slate-200" />
                          <div
                            className="absolute left-0 h-[2px] rounded-full bg-blue-700"
                            style={{ width: `${donePct}%` }}
                          />
                          <div className="absolute inset-0 grid grid-cols-9 items-center">
                            {o.milestones.map((m) => (
                              <div key={m.name} title={`${m.name}: ${m.status}`} className="flex justify-center">
                                {m.status === 'done' ? (
                                  <span className="h-2.5 w-[2px] rounded-full bg-blue-700" />
                                ) : m.status === 'overdue' ? (
                                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600 ring-2 ring-rose-100" />
                                ) : m.status === 'active' ? (
                                  <span className="h-2.5 w-2.5 rounded-full border-2 border-blue-700 bg-white" />
                                ) : (
                                  <span className="h-2 w-[1.5px] bg-slate-300" />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Status pill + hairline action buttons */}
                      <div className="col-span-3 flex items-center justify-end gap-2">
                        {isShipped ? (
                          <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                            Shipped
                          </span>
                        ) : (
                          <>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                o.milestone_delay_days > 0
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {o.milestone_delay_days > 0 ? `${o.milestone_delay_days}d over` : 'On track'}
                            </span>
                            <button
                              type="button"
                              disabled={busy === `${o.id}-complete_next`}
                              onClick={() => act(o.id, 'complete_next')}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                            >
                              <Check className="h-3.5 w-3.5 text-slate-500" />
                              Mark done
                            </button>
                            {o.milestone_delay_days > 0 && (
                              <button
                                type="button"
                                disabled={busy === `${o.id}-replan`}
                                onClick={() => act(o.id, 'replan')}
                                title="AI Re-plan (-2d)"
                                className="inline-flex h-8 items-center rounded-lg border border-blue-200 bg-blue-50/70 px-2 text-xs font-medium text-blue-800 transition hover:bg-blue-100 disabled:opacity-40"
                              >
                                -2d
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center gap-5 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-[2px] bg-blue-700" /> Done
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-600" /> Overdue
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full border-2 border-blue-700 bg-white" /> Next milestone
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Raw Material Cover */}
      {(tab === 'all' || tab === 'materials') && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs sm:p-6">
          <div className="mb-4 flex items-baseline gap-2.5">
            <h2 className="text-sm font-semibold text-slate-900">Raw material cover vs supplier lead time</h2>
            <span className="text-xs text-slate-500">Short cover compresses sewing days and drives rework</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="pb-2.5">Material</th>
                  <th className="pb-2.5">Category</th>
                  <th className="pb-2.5">Free / Allocated</th>
                  <th className="pb-2.5">Cover vs Lead Time</th>
                  <th className="pb-2.5">Impacted Styles</th>
                  <th className="pb-2.5">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materials.map((m) => {
                  const isShort = m.days_of_cover < m.lead_time_days;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="py-3">
                        <div className="font-medium text-slate-900">{m.name}</div>
                        <div className="text-[11px] text-slate-500">{m.supplier}</div>
                      </td>
                      <td className="py-3 text-slate-600">{m.category}</td>
                      <td className="py-3 font-mono text-slate-700">
                        {m.free_stock.toLocaleString('en-IN')} / {m.allocated_stock.toLocaleString('en-IN')} {m.unit}
                      </td>
                      <td className="py-3 font-mono font-semibold">
                        <span className={isShort ? 'text-rose-600' : 'text-emerald-700'}>{m.days_of_cover}d</span>{' '}
                        <span className="font-normal text-slate-400">/ {m.lead_time_days}d LT</span>
                      </td>
                      <td className="py-3 font-mono text-blue-700">{m.impacted_styles}</td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            m.rush_rework_risk === 'Critical'
                              ? 'bg-rose-50 text-rose-700'
                              : m.rush_rework_risk === 'High'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {(m.rush_rework_risk === 'Critical' || m.rush_rework_risk === 'High') && (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {m.rush_rework_risk}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
                              {/* slack */}
