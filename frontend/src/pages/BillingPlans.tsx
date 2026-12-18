import { useCallback, useEffect, useState } from 'react';
import { CreditCard, CheckCircle2, Coins, Building2, Zap, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';

interface Plan {
  id: string;
  name: string;
  price_inr: number;
  price_usd: number;
  monthly_credits: number;
  seats: number;
  features: string[];
}

interface Org {
  id: string;
  name: string;
  account_type: string;
  plan_tier: string;
  credits_balance: number;
  monthly_credit_limit: number;
  owner_email: string;
}

interface LedgerRow {
  id: number;
  delta_credits: number;
  balance_after: number;
  reason: string;
  provider: string;
  reference_id: string;
  created_at: string;
}

export function BillingPlans({ onRequireAuth }: { onRequireAuth: () => void }) {
  const [org, setOrg] = useState<Org | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [provider, setProvider] = useState<'sandbox' | 'stripe' | 'cashfree'>('sandbox');
  const [gateways, setGateways] = useState({ stripe_configured: false, cashfree_configured: false, sandbox_enabled: true });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getBillingSummary();
      setOrg(res.organization as unknown as Org | null);
      setPlans(res.plans as unknown as Plan[]);
      setLedger(res.ledger as unknown as LedgerRow[]);
      setGateways(res.gateways);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCheckout(planId: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.checkoutBilling({ plan_id: planId, provider });
      if (res.checkout_url) {
        window.open(res.checkout_url, '_blank', 'noopener,noreferrer');
      }
      setMsg(
        `Plan updated via ${res.provider.toUpperCase()} (Ref: ${res.reference_id}). New credit balance: ${String(
          res.organization.credits_balance
        )}.`
      );
      await load();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    } finally {
      setBusy(false);
    }
  }

  async function handleConsumeDemoCredit() {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.consumeCredit(5, 'AI Dye-House Shade Correction + MCP Skill');
      setMsg(`Consumed 5 AI credits. Remaining balance: ${res.credits_remaining}.`);
      await load();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-blue-700 uppercase">
            <CreditCard className="h-3.5 w-3.5" />
            MULTI-TENANT WORKSPACES, PLANS &amp; CREDIT BILLING
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Subscription Tiers, AI Credits &amp; Payment Gateways
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-600 sm:text-sm">
            Manage Individual or Organization/Mill workspaces, AI/MCP credit quotas, and Stripe or
            Cashfree payment upgrades.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!org && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="min-h-[40px] rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Sign In / Create Workspace
            </button>
          )}
          {org && (
            <button
              type="button"
              disabled={busy}
              onClick={handleConsumeDemoCredit}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Test Deduct 5 AI Credits
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {err}
        </div>
      )}

      {/* Active Workspace Summary */}
      {org && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <Building2 className="h-3.5 w-3.5 text-blue-700" />
              Active Workspace ({org.account_type})
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">{org.name}</div>
            <div className="font-mono text-[11px] text-slate-500">{org.id} · {org.owner_email}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Current Plan Tier
            </div>
            <div className="mt-1 text-base font-bold text-blue-700 uppercase">{org.plan_tier.replace('_', ' ')}</div>
            <div className="text-[11px] text-slate-500">Monthly quota: {org.monthly_credit_limit.toLocaleString()} credits</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <Coins className="h-3.5 w-3.5 text-amber-600" />
              Available AI &amp; MCP Credits
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
              {org.credits_balance.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">Persisted in Render PostgreSQL</div>
          </div>
        </div>
      )}

      {/* Payment Gateway Selector */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs">
        <span className="font-bold text-slate-700">Payment Gateway:</span>
        {(['sandbox', 'stripe', 'cashfree'] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setProvider(g)}
            className={`min-h-[36px] rounded-lg px-3 py-1.5 font-semibold transition ${
              provider === g
                ? 'bg-blue-700 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {g === 'sandbox'
              ? 'Instant Sandbox Test'
              : g === 'stripe'
              ? `Stripe ${gateways.stripe_configured ? '(Live Key)' : '(Ready)'}`
              : `Cashfree INR ${gateways.cashfree_configured ? '(Sandbox Key)' : '(Ready)'}`}
          </button>
        ))}
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const isCurrent = org?.plan_tier === p.id;
          return (
            <div
              key={p.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
                p.id === 'mill_pro' ? 'border-blue-500 bg-white ring-2 ring-blue-100' : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">{p.name}</h2>
                  {isCurrent && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 uppercase">
                      Active
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-slate-900">
                    ₹{p.price_inr.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-500">/ mo (${p.price_usd})</span>
                </div>
                <div className="mt-1 text-xs font-semibold text-blue-700">
                  {p.monthly_credits.toLocaleString()} AI credits · Up to {p.seats} seats
                </div>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleCheckout(p.id)}
                className={`mt-5 min-h-[42px] w-full rounded-xl py-2 text-xs font-bold transition ${
                  p.id === 'mill_pro'
                    ? 'bg-blue-700 text-white hover:bg-blue-800'
                    : 'border border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100'
                }`}
              >
                {isCurrent ? `Top Up +${p.monthly_credits.toLocaleString()} Credits` : `Select ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Credit Ledger */}
      {ledger.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
            Credit Ledger &amp; Payment History
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5">Gateway</th>
                  <th className="px-4 py-2.5">Delta</th>
                  <th className="px-4 py-2.5">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{row.created_at}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.reason}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-blue-700 uppercase">{row.provider}</td>
                    <td
                      className={`px-4 py-2.5 font-mono font-bold ${
                        row.delta_credits >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.delta_credits >= 0 ? `+${row.delta_credits}` : row.delta_credits}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{row.balance_after}</td>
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
