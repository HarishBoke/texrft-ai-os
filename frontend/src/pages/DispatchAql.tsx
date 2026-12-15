import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Truck, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { api } from '../api/client';
import type { StyleOrder, TrimBomItem } from '../types';

export function DispatchAql({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [orders, setOrders] = useState<StyleOrder[]>([]);
  const [bom, setBom] = useState<TrimBomItem[]>([]);
  const [weekly, setWeekly] = useState<Array<{ week: string; packed: number; plan: number }>>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    const res = await api.getDispatch();
    setOrders(res.style_orders);
    setBom(res.trims_bom);
    setWeekly(res.weekly_packed);
  }

  useEffect(() => {
    load();
  }, []);

  async function runAction(
    orderId: string,
    action: 'advance_stage' | 'book_inspection' | 'pass_inspection' | 'generate_eway'
  ) {
    setBusy(`${orderId}-${action}`);
    try {
      await api.dispatchAction(orderId, action);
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
          Production, Trims BOM &amp; AQL 2.5 Dispatch Tracker
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Cutting Table to Truck — Predictive AQL 2.5 First-Time Pass Gate
        </h1>
      </div>

      {/* Style Orders Pipeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Truck className="h-4 w-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Style Orders: Cut · Stitch · Finish · Pack · AQL 2.5
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="pb-2.5 pr-3">Style &amp; Buyer</th>
                <th className="pb-2.5 pr-3">Cut · Stitch · Finish</th>
                <th className="pb-2.5 pr-3">Packed / Cartons</th>
                <th className="pb-2.5 pr-3">AI AQL 2.5 Prob</th>
                <th className="pb-2.5 pr-3">Inspection</th>
                <th className="pb-2.5 pr-3">LR &amp; E-Way Bill</th>
                <th className="pb-2.5 text-right">Next Step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const prob = o.aql_pass_probability ?? 92;
                return (
                  <tr key={o.id}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{o.style_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.id} · {o.buyer}, {o.buyer_city}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-700">
                      {o.cut_qty.toLocaleString('en-IN')} · {o.stitched_qty.toLocaleString('en-IN')}{' '}
                      · {o.finished_qty.toLocaleString('en-IN')}
                      <div className="text-slate-400">of {o.order_qty.toLocaleString('en-IN')} pcs</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-700">
                      {o.packed_qty.toLocaleString('en-IN')} pcs
                      <div className="text-slate-400">
                        {o.cartons_packed}/{o.cartons_total} cartons
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                          prob >= 94
                            ? 'bg-emerald-50 text-emerald-700'
                            : prob >= 90
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {prob}%
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          o.aql_status === 'Passed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : o.aql_status.startsWith('Booked')
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {o.aql_status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-600">{o.lr_eway}</td>
                    <td className="py-3 text-right">
                      {o.aql_status === 'Passed' && o.lr_eway === '-' ? (
                        <button
                          disabled={busy === `${o.id}-generate_eway`}
                          onClick={() => runAction(o.id, 'generate_eway')}
                          className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          Generate E-Way
                        </button>
                      ) : o.aql_status.startsWith('Booked') ? (
                        <button
                          disabled={busy === `${o.id}-pass_inspection`}
                          onClick={() => runAction(o.id, 'pass_inspection')}
                          className="rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                        >
                          Mark AQL Passed
                        </button>
                      ) : o.aql_status === 'Not booked' ? (
                        <button
                          disabled={busy === `${o.id}-book_inspection`}
                          onClick={() => runAction(o.id, 'book_inspection')}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Book AQL 2.5
                        </button>
                      ) : o.aql_status === 'Passed' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Dispatched
                        </span>
                      ) : (
                        <button
                          disabled={busy === `${o.id}-advance_stage`}
                          onClick={() => runAction(o.id, 'advance_stage')}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Advance Stage
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Split: Weekly Packed Chart + Trims BOM */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-5">
          <h3 className="text-sm font-semibold text-slate-900">Pieces Packed Per Week</h3>
          <p className="mb-3 text-xs text-slate-500">Against 15,000 pcs/week dispatch plan</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={15000} stroke="#0D9488" strokeDasharray="4 4" />
                <Bar dataKey="packed" name="Packed" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-7">
          <div className="mb-3 flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Trims BOM &amp; DTM Shade Compatibility
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="pb-2">Style · Trim</th>
                  <th className="pb-2">Qty (+Wastage)</th>
                  <th className="pb-2">Vendor &amp; Rate</th>
                  <th className="pb-2">Shade / RFT Lock</th>
                  <th className="pb-2">PO Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bom.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5">
                      <span className="font-mono font-semibold text-blue-700">{b.style_code}</span>{' '}
                      <span className="font-medium text-slate-900">{b.trim_name}</span>
                    </td>
                    <td className="py-2.5 font-mono text-slate-700">
                      {b.total_required.toLocaleString('en-IN')} (+{b.wastage_pct}%)
                    </td>
                    <td className="py-2.5 text-slate-600">
                      {b.preferred_vendor} · ₹{b.rate_inr}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          b.lot_match_status.includes('Pending')
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {b.lot_match_status}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-600">{b.po_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
