import { useEffect, useState } from 'react';
import { Calendar, AlertTriangle, Package } from 'lucide-react';
import { api } from '../api/client';
import type { RawMaterial, StyleOrder } from '../types';

export function TnaMaterials({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [orders, setOrders] = useState<StyleOrder[]>([]);
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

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

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
          TNA Calendar &amp; Raw Material Cover
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Prevent Rush-Induced Rework by Protecting Schedule &amp; Fabric Cover
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Late fabric delivery and overdue milestones compress sewing days — the #1 hidden driver of
          end-line rejection spikes.
        </p>
      </div>

      {/* Raw Material Cover */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Package className="h-4 w-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Raw Material Days of Cover vs Supplier Lead Time
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="pb-2">Material</th>
                <th className="pb-2">Category</th>
                <th className="pb-2">Free / Allocated</th>
                <th className="pb-2">Cover vs Lead Time</th>
                <th className="pb-2">Impacted Styles</th>
                <th className="pb-2">Rush-Rework Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((m) => {
                const isShort = m.days_of_cover < m.lead_time_days;
                return (
                  <tr key={m.id}>
                    <td className="py-3">
                      <div className="font-semibold text-slate-900">{m.name}</div>
                      <div className="text-[11px] text-slate-500">{m.supplier}</div>
                    </td>
                    <td className="py-3 text-slate-600">{m.category}</td>
                    <td className="py-3 font-mono text-slate-700">
                      {m.free_stock.toLocaleString('en-IN')} /{' '}
                      {m.allocated_stock.toLocaleString('en-IN')} {m.unit}
                    </td>
                    <td className="py-3 font-mono font-semibold">
                      <span className={isShort ? 'text-rose-600' : 'text-emerald-700'}>
                        {m.days_of_cover}d
                      </span>{' '}
                      <span className="font-normal text-slate-400">/ {m.lead_time_days}d LT</span>
                    </td>
                    <td className="py-3 font-mono text-blue-700">{m.impacted_styles}</td>
                    <td className="py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          m.rush_rework_risk === 'Critical'
                            ? 'bg-rose-50 text-rose-700'
                            : m.rush_rework_risk === 'High'
                              ? 'bg-amber-50 text-amber-700'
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
      </div>

      {/* 9-Milestone TNA Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Calendar className="h-4 w-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            9-Milestone Backward TNA Matrix
          </h2>
        </div>
        <div className="space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-blue-700">{o.style_code}</span>
                  <span className="ml-2 text-sm font-semibold text-slate-900">{o.style_name}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {o.buyer}, {o.buyer_city} · Ex-factory {o.ex_factory_date}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {o.next_milestone !== 'Dispatched' && (
                    <>
                      <button
                        disabled={busy === `${o.id}-complete_next`}
                        onClick={() => act(o.id, 'complete_next')}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                      >
                        Mark {o.next_milestone} Done
                      </button>
                      {o.milestone_delay_days > 0 && (
                        <button
                          disabled={busy === `${o.id}-replan`}
                          onClick={() => act(o.id, 'replan')}
                          className="rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          AI Re-plan (-2d)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-9">
                {o.milestones.map((m) => (
                  <div
                    key={m.name}
                    className={`rounded-md px-2 py-1.5 text-center text-[10px] font-semibold ${
                      m.status === 'done'
                        ? 'bg-blue-600 text-white'
                        : m.status === 'overdue'
                          ? 'bg-rose-600 text-white'
                          : m.status === 'active'
                            ? 'bg-teal-600 text-white'
                            : 'bg-white text-slate-500 ring-1 ring-slate-200'
                    }`}
                  >
                    {m.name}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
