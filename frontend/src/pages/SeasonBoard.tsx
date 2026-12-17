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
  Droplets,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Sparkles,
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

export function SeasonBoard({ data, onRefresh, onNavigate, onRequireAuth }: Props) {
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
    return <div className="p-8 text-sm text-slate-500">Loading Season &amp; RFT Board…</div>;
  }

  const { kpis, style_orders, approvals, factory_pulse, season_cutoffs } = data;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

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
    <div className="space-y-6">
      {/* Executive Header & Diagnostic Narrative */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Executive Season &amp; RFT Command Board
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {kpis.headline}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {style_orders.length} active style orders tracked end-to-end from lab-dip dyeing and
            4-point fabric inspection through inline DHU and AQL 2.5 dispatch.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            onClick={() => setNewOrderOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            New Style Order
          </button>
          <a
            href="/api/v1/export/orders.csv"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            CSV
          </a>
          <button
            onClick={() => onNavigate('/dyeing')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
          >
            <Droplets className="h-3.5 w-3.5 shrink-0" />
            Dye-House RFT
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          RBAC / Auth Guardrail: {actionError}
        </div>
      )}

      {newOrderOpen && (
        <form
          onSubmit={handleCreateOrder}
          className="grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs sm:grid-cols-4"
        >
          <input
            required
            placeholder="Style Code (e.g. RN-40)"
            value={orderForm.style_code}
            onChange={(e) => setOrderForm({ ...orderForm, style_code: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono"
          />
          <input
            required
            placeholder="Style Name"
            value={orderForm.style_name}
            onChange={(e) => setOrderForm({ ...orderForm, style_name: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2"
          />
          <input
            required
            placeholder="Buyer Name"
            value={orderForm.buyer}
            onChange={(e) => setOrderForm({ ...orderForm, buyer: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={100}
              value={orderForm.order_qty}
              onChange={(e) => setOrderForm({ ...orderForm, order_qty: Number(e.target.value) })}
              className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono"
            />
            <button
              type="submit"
              className="flex-1 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800"
            >
              Create + TNA
            </button>
          </div>
        </form>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Plant RFT Score</span>
            <ShieldCheck className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.plant_rft_pct}%
            </span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              Target {kpis.plant_rft_target}%
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Dye {kpis.dye_rft_pct}% · Vision {kpis.vision_pass_pct}% · Floor{' '}
            {(100 - kpis.avg_dhu_pct).toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Rework Saved</span>
            <TrendingUp className="h-4 w-4 text-teal-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="whitespace-nowrap font-mono text-2xl font-bold tabular-nums text-slate-900 xl:text-3xl">
              {formatInr(kpis.rework_saved_inr)}
            </span>
            <span className="whitespace-nowrap rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
              {kpis.water_saved_kl} KL water
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Conservative gain vs 70% industry RFT baseline
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Line Efficiency &amp; DHU</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.line_efficiency_pct}%
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                kpis.avg_dhu_pct <= 2.5
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              DHU {kpis.avg_dhu_pct}%
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Target 86% efficiency · Target DHU ≤ 2.5%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Dispatches Due This Week</span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900">
              {kpis.dispatches_due_week}
            </span>
            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              {kpis.short_material_count} fabric tight
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {kpis.overdue_style_count} style(s) with overdue TNA milestones
          </div>
        </div>
      </div>

      {/* Main Asymmetric Grid: 8 cols left / 4 cols right */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 8 cols */}
        <div className="space-y-6 xl:col-span-8">
          {/* TNA Calendar Timeline */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  TNA Calendar &amp; RFT Readiness
                </h2>
                <p className="text-xs text-slate-500">
                  9 milestones per style order · Late fabric &amp; overdue milestones drive rush rework
                </p>
              </div>
              <button
                onClick={() => onNavigate('/tna')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Full TNA <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {style_orders.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-[200px]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-700">
                        {o.style_code}
                      </span>
                      <span className="text-sm font-medium text-slate-900">
                        {o.style_name.replace(`${o.style_code} `, '')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {o.buyer} · {o.order_qty.toLocaleString('en-IN')} pcs · AQL{' '}
                      <span className="font-mono font-medium text-slate-700">
                        {o.aql_pass_probability}%
                      </span>
                    </div>
                  </div>

                  {/* 9-Milestone Pills */}
                  <div className="flex flex-1 items-center gap-1">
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

                  {/* Status + Quick Actions */}
                  <div className="flex items-center justify-end gap-2 sm:min-w-[210px]">
                    {o.milestone_delay_days > 0 ? (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        {o.next_milestone} {o.milestone_delay_days}d late
                      </span>
                    ) : o.next_milestone === 'Dispatched' ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Shipped
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {o.slack_days}d slack
                      </span>
                    )}

                    {o.next_milestone !== 'Dispatched' && (
                      <div className="flex items-center gap-1">
                        <button
                          disabled={busyId === `${o.id}-complete_next`}
                          onClick={() => handleMilestone(o.id, 'complete_next')}
                          title={`Mark ${o.next_milestone} done`}
                          className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40"
                        >
                          Done
                        </button>
                        {o.milestone_delay_days > 0 && (
                          <button
                            disabled={busyId === `${o.id}-replan`}
                            onClick={() => handleMilestone(o.id, 'replan')}
                            title="AI Re-plan to recover slack"
                            className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40"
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

          {/* Bottom Split: Pieces Stitched Chart + Factory Pulse */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">
                Pieces Stitched vs Order Qty
              </h3>
              <p className="mb-3 text-xs text-slate-500">Live progress across active styles</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stitchedChart} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="styleCode" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        borderColor: '#E2E8F0',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="Stitched" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Order" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Factory Pulse</h3>
                  <p className="text-xs text-slate-500">Live AI agent &amp; shop-floor events</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                  {factory_pulse.length} events
                </span>
              </div>
              <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                {factory_pulse.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs"
                  >
                    <div className="font-medium text-slate-800">{ev.message}</div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                      <span
                        className={`inline-block h-1.5 w-1.5 rounded-full ${
                          ev.severity === 'critical'
                            ? 'bg-rose-500'
                            : ev.severity === 'warning'
                              ? 'bg-amber-500'
                              : ev.severity === 'success'
                                ? 'bg-emerald-500'
                                : 'bg-blue-500'
                        }`}
                      />
                      <span>{ev.actor}</span>
                      <span>·</span>
                      <span>{ev.created_at}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 cols: Sign-off Queue, Leaving This Week, Season Cut-offs */}
        <div className="space-y-6 xl:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Needs Owner Sign-Off</h2>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-700">
                {pendingApprovals.length} · {formatInr(kpis.pending_approvals_inr)}
              </span>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-4 text-center text-xs font-medium text-emerald-700">
                All AI-drafted dye recipes, POs, and QC holds are signed off.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingApprovals.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-800">
                          {item.category}
                        </span>
                        <div className="mt-1 text-xs font-semibold text-slate-900">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.vendor_or_unit}</div>
                      </div>
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900">
                        {formatInr(item.amount_inr)}
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">{item.detail}</p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handleApproval(item.id, 'rejected')}
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        disabled={busyId === item.id}
                        onClick={() => handleApproval(item.id, 'approved')}
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400">
              Guardrail: AI drafts recipes &amp; POs; pricing, vendor commitments, and bulk shade
              overrides always wait for owner sign-off.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Leaving This Week</h3>
              <button
                onClick={() => onNavigate('/dispatch')}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Tracker →
              </button>
            </div>
            <div className="space-y-2.5">
              {style_orders
                .filter((o) => o.days_to_dispatch > 0 && o.days_to_dispatch <= 7)
                .map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{o.style_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.packed_qty.toLocaleString('en-IN')} / {o.order_qty.toLocaleString('en-IN')} packed · AQL{' '}
                        {o.aql_pass_probability}%
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      in {o.days_to_dispatch}d
                    </span>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-900">Season Cut-Offs</h3>
            </div>
            <div className="space-y-2.5">
              {season_cutoffs.map((c) => (
                <div
                  key={c.name}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{c.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.region} · {c.open_orders} orders
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                    {c.days_left}d
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
