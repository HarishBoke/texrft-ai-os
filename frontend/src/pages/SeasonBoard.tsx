import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Plus,
  FileSpreadsheet,
} from 'lucide-react';
import { api, formatInr } from '../api/client';
import type { OverviewResponse } from '../types';

interface Props {
  data: OverviewResponse | null;
  onRefresh: () => void;
  onNavigate: (path: string) => void;
  onRequireAuth?: () => void;
}

type BoardTab = 'priority' | 'orders' | 'analytics';

export function SeasonBoard({ data, onRefresh, onNavigate, onRequireAuth }: Props) {
  const [tab, setTab] = useState<BoardTab>('priority');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    style_code: 'RN-40',
    style_name: 'RN-40 Seam-Sealed Rain Jacket',
    buyer: 'Malabar Retail',
    buyer_city: 'Kozhikode',
    season: 'NE Monsoon',
    order_qty: 3500,
    pcs_per_carton: 35,
    ex_factory_date: '22 Feb',
    days_to_dispatch: 34,
    order_value_inr: 2150000,
  });

  if (!data) {
    return <div className="p-8 text-sm text-slate-600">Loading Season &amp; RFT Board…</div>;
  }

  const { kpis, style_orders, approvals, factory_pulse, season_cutoffs } = data;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const leavingSoon = style_orders.filter((o) => o.days_to_dispatch > 0 && o.days_to_dispatch <= 7);

  const stitchedChart = style_orders.slice(0, 7).map((o) => ({
    styleCode: o.style_code,
    Stitched: o.stitched_qty,
    Order: o.order_qty,
  }));

  async function handleApproval(id: string, decision: 'approved' | 'rejected') {
    setBusyId(id);
    setActionError(null);
    try {
      await api.decideApproval(id, decision);
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      if (msg.toLowerCase().includes('authentication required') && onRequireAuth) onRequireAuth();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMilestone(orderId: string, action: 'complete_next' | 'replan') {
    setBusyId(`${orderId}-${action}`);
    setActionError(null);
    try {
      await api.updateMilestone(orderId, action);
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      if (msg.toLowerCase().includes('authentication required') && onRequireAuth) onRequireAuth();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    try {
      await api.createOrder(orderForm);
      setNewOrderOpen(false);
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      if (msg.toLowerCase().includes('authentication required') && onRequireAuth) onRequireAuth();
    }
  }

  return (
    <div className="space-y-8">
      {/* Calm Executive Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">
            {kpis.headline}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {style_orders.length} active style orders tracked from lab-dip dyeing and 4-point vision
            inspection to AQL 2.5 dispatch.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('orders');
              setNewOrderOpen((v) => !v);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" />
            New Style Order
          </button>
          <a
            href="/api/v1/export/orders.csv"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export CSV
          </a>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          {actionError}
        </div>
      )}

      {/* 4 Clean Executive KPI Cards */}
      <section aria-label="Key plant metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Plant RFT Score</span>
            <ShieldCheck className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.plant_rft_pct}%
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              Target {kpis.plant_rft_target}%
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Dye {kpis.dye_rft_pct}% · Vision {kpis.vision_pass_pct}%
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Monthly Rework Saved</span>
            <TrendingUp className="h-4 w-4 text-teal-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {formatInr(kpis.rework_saved_inr)}
            </span>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
              {kpis.water_saved_kl} KL
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600">Water &amp; re-dye cost avoided</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Line Efficiency</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.line_efficiency_pct}%
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                kpis.avg_dhu_pct <= 2.5
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              DHU {kpis.avg_dhu_pct}%
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600">Goal: 86% eff · DHU ≤ 2.5%</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Dispatches This Week</span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.dispatches_due_week}
            </span>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
              {kpis.overdue_style_count} late
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {kpis.short_material_count} fabric lot(s) tight on cover
          </p>
        </div>
      </section>

      {/* Focused Progressive-Disclosure View Switcher */}
      <div
        role="tablist"
        aria-label="Season Board views"
        className="inline-flex w-full gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:w-auto"
      >
        {[
          { id: 'priority' as const, label: `Priority Actions (${pendingApprovals.length})` },
          { id: 'orders' as const, label: `TNA & All Orders (${style_orders.length})` },
          { id: 'analytics' as const, label: 'Production & Pulse' },
        ].map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] flex-1 rounded-xl px-4 py-2 text-xs font-semibold transition sm:flex-none ${
              tab === t.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRIORITY ACTIONS (Calm, Focused Default View) */}
      {tab === 'priority' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Owner Sign-Off Queue */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Needs Owner Sign-Off</h2>
                <p className="text-xs text-slate-600">
                  AI drafts dye corrections &amp; POs; pricing and bulk overrides always require approval.
                </p>
              </div>
              <span className="rounded-full bg-amber-50 px-3 py-1 font-mono text-xs font-bold text-amber-800">
                {pendingApprovals.length} · {formatInr(kpis.pending_approvals_inr)}
              </span>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center text-sm font-medium text-emerald-800">
                All AI-drafted dye recipes, POs, and QC holds are signed off.
              </div>
            ) : (
              <div className="space-y-3.5">
                {pendingApprovals.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-blue-800 uppercase">
                          {item.category}
                        </span>
                        <div className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</div>
                        <div className="text-xs text-slate-600">{item.vendor_or_unit}</div>
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                        {formatInr(item.amount_inr)}
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.detail}</p>
                    <div className="mt-3.5 flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleApproval(item.id, 'rejected')}
                        className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-40"
                      >
                        <XCircle className="h-4 w-4" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleApproval(item.id, 'approved')}
                        className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Leaving This Week + Season Cutoffs */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Leaving This Week</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/dispatch')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  Dispatch Tracker <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-3">
                {leavingSoon.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{o.style_name}</div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {o.packed_qty.toLocaleString('en-IN')} / {o.order_qty.toLocaleString('en-IN')} packed · AQL {o.aql_pass_probability}%
                      </div>
                    </div>
                    <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-800">
                      {o.days_to_dispatch}d
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-slate-600" />
                <h2 className="text-base font-bold text-slate-900">Season Cut-Offs</h2>
              </div>
              <div className="space-y-2.5">
                {season_cutoffs.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-slate-600">{c.region}</div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold text-slate-900">{c.days_left}d left</div>
                      <div className="text-[11px] text-slate-500">{c.open_orders} open orders</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TNA & ALL STYLE ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-5">
          {newOrderOpen && (
            <form
              onSubmit={handleCreateOrder}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-5 text-xs sm:grid-cols-4"
            >
              <input
                required
                placeholder="Style Code (e.g. RN-40)"
                value={orderForm.style_code}
                onChange={(e) => setOrderForm({ ...orderForm, style_code: e.target.value })}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Style Name"
                value={orderForm.style_name}
                onChange={(e) => setOrderForm({ ...orderForm, style_name: e.target.value })}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                required
                placeholder="Buyer Name"
                value={orderForm.buyer}
                onChange={(e) => setOrderForm({ ...orderForm, buyer: e.target.value })}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={100}
                  value={orderForm.order_qty}
                  onChange={(e) => setOrderForm({ ...orderForm, order_qty: Number(e.target.value) })}
                  className="min-h-[40px] w-28 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
                />
                <button
                  type="submit"
                  className="min-h-[40px] flex-1 rounded-xl bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">TNA Calendar &amp; RFT Readiness</h2>
                <p className="text-xs text-slate-600">9-milestone progress across every active style order</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/tna')}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Full TNA View <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {style_orders.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-[210px]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700">{o.style_code}</span>
                      <span className="text-sm font-semibold text-slate-900">
                        {o.style_name.replace(`${o.style_code} `, '')}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600">
                      {o.buyer} · {o.order_qty.toLocaleString('en-IN')} pcs · AQL {o.aql_pass_probability}%
                    </div>
                  </div>

                  <div className="flex flex-1 items-center gap-1.5">
                    {o.milestones.map((m) => (
                      <div
                        key={m.name}
                        title={`${m.name}: ${m.status}`}
                        className={`h-2.5 flex-1 rounded-full ${
                          m.status === 'done'
                            ? 'bg-blue-600'
                            : m.status === 'overdue'
                              ? 'bg-rose-500'
                              : m.status === 'active'
                                ? 'bg-teal-500'
                                : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-2 sm:min-w-[210px]">
                    {o.milestone_delay_days > 0 ? (
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                        {o.next_milestone} {o.milestone_delay_days}d late
                      </span>
                    ) : o.next_milestone === 'Dispatched' ? (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        Shipped
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {o.slack_days}d slack
                      </span>
                    )}

                    {o.next_milestone !== 'Dispatched' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === `${o.id}-complete_next`}
                          onClick={() => handleMilestone(o.id, 'complete_next')}
                          className="min-h-[32px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-40"
                        >
                          Done
                        </button>
                        {o.milestone_delay_days > 0 && (
                          <button
                            type="button"
                            disabled={busyId === `${o.id}-replan`}
                            onClick={() => handleMilestone(o.id, 'replan')}
                            className="min-h-[32px] rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40"
                          >
                            Re-plan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCTION CHART & FACTORY PULSE */}
      {tab === 'analytics' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">Pieces Stitched vs Order Qty</h2>
            <p className="mb-4 text-xs text-slate-600">Live production completion across active styles</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stitchedChart} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="styleCode" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="Stitched" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Order" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Factory Pulse</h2>
                <p className="text-xs text-slate-600">Live AI agent &amp; shop-floor activity feed</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                {factory_pulse.length} events
              </span>
            </div>
            <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
              {factory_pulse.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-3 text-xs"
                >
                  <div className="font-medium text-slate-900">{ev.message}</div>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${
                        ev.severity === 'critical'
                          ? 'bg-rose-500'
                          : ev.severity === 'warning'
                            ? 'bg-amber-500'
                            : ev.severity === 'success'
                              ? 'bg-emerald-500'
                              : 'bg-blue-500'
                      }`}
                    />
                    <span className="font-semibold text-slate-700">{ev.actor}</span>
                    <span>·</span>
                    <span>{ev.created_at}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
