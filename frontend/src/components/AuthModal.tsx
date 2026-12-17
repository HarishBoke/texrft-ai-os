import { useState } from 'react';
import { Lock, X, ShieldCheck, LogOut } from 'lucide-react';
import { api, clearAuthSession, setAuthSession, type AuthUser } from '../api/client';

const DEMO_ROLES = [
  { email: 'jignesh@taptitextiles.in', label: 'Jignesh Patel', role: 'owner', desc: 'Full approvals, POs, users & API keys' },
  { email: 'meera@taptitextiles.in', label: 'Meera Shah', role: 'master_dyer', desc: 'Dye corrections & .QTX spectro upload' },
  { email: 'kiran@taptitextiles.in', label: 'Kiran Joshi', role: 'qc_lead', desc: '4-Point Vision holds & AQL 2.5 gate' },
  { email: 'keval@taptitextiles.in', label: 'Keval Shah', role: 'floor_supervisor', desc: 'Hourly DHU logging & line rebalance' },
  { email: 'priya@taptitextiles.in', label: 'Priya Nair', role: 'merchandiser', desc: 'Style order CRUD & TNA milestones' },
];

export function AuthModal({
  open,
  user,
  onClose,
  onAuthChange,
}: {
  open: boolean;
  user: AuthUser | null;
  onClose: () => void;
  onAuthChange: (u: AuthUser | null) => void;
}) {
  const [email, setEmail] = useState('jignesh@taptitextiles.in');
  const [password, setPassword] = useState('TexRFT@2026');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  async function doLogin(targetEmail: string, targetPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(targetEmail, targetPassword);
      setAuthSession(res.access_token, res.user);
      onAuthChange(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  function handleSignOut() {
    clearAuthSession();
    onAuthChange(null);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">TexRFT Independent Auth &amp; RBAC</h2>
              <p className="text-[11px] text-slate-500">Self-hosted JWT + bcrypt · Zero external lock-in</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {user && (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <div>
                <div className="font-semibold text-emerald-900">{user.name}</div>
                <div className="text-[11px] text-emerald-700">
                  {user.email} · role: <span className="font-mono font-bold">{user.role}</span>
                </div>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <LogOut className="h-3 w-3" /> Sign out
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            doLogin(email, password);
          }}
          className="mt-4 space-y-3 text-xs"
        >
          <label className="block">
            <span className="font-medium text-slate-600">Mill Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-600">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </label>
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
          >
            {loading ? 'Signing in…' : 'Sign In with JWT'}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Quick Switch Mill Role (Tests Real Backend RBAC)
          </div>
          <div className="space-y-1.5">
            {DEMO_ROLES.map((r) => (
              <button
                key={r.email}
                disabled={loading}
                onClick={() => doLogin(r.email, 'TexRFT@2026')}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs transition hover:border-blue-300 hover:bg-blue-50/50"
              >
                <div>
                  <span className="font-semibold text-slate-900">{r.label}</span>
                  <span className="ml-2 text-[11px] text-slate-500">{r.desc}</span>
                </div>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                  {r.role}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
