import { useEffect, useState } from 'react';
import { Lock, X, ShieldCheck, LogOut, Building2, User, KeyRound, Mail } from 'lucide-react';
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
  const [demoMode, setDemoMode] = useState(true);
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'invite' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<'organization' | 'individual'>('organization');
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite');
    const rst = params.get('reset');
    if (inv) {
      setMode('invite');
      setTokenInput(inv);
    } else if (rst) {
      setMode('reset');
      setTokenInput(rst);
    }
    api
      .getSystemConfig()
      .then((cfg) => {
        setDemoMode(cfg.demo_mode);
        if (cfg.demo_mode && !email && !inv && !rst) {
          setEmail('jignesh@taptitextiles.in');
          setPassword('TexRFT@2026');
        } else if (!cfg.demo_mode && email === 'jignesh@taptitextiles.in') {
          setEmail('');
          setPassword('');
        }
      })
      .catch(() => {});
  }, [open]);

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

  async function doSignup() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.signup({
        name,
        email,
        password,
        account_type: accountType,
        organization_name: accountType === 'organization' ? orgName : undefined,
      });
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

  async function doForgot() {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.forgotPassword(email);
      setInfo(res.message);
      if (res.dev_reset_token) {
        setTokenInput(res.dev_reset_token);
        setMode('reset');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function doReset() {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.resetPassword(tokenInput, password);
      setInfo(res.message);
      setPassword('');
      setMode('signin');
      window.history.replaceState({}, '', window.location.pathname);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function doAcceptInvite() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.acceptInvite({
        token: tokenInput,
        password,
        name: name.trim() || undefined,
      });
      setAuthSession(res.access_token, res.user);
      onAuthChange(res.user);
      window.history.replaceState({}, '', window.location.pathname);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">TexRFT Independent Auth &amp; RBAC</h2>
              <p className="text-[11px] text-slate-500">JWT + bcrypt · Org &amp; Individual Workspaces</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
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
                  {user.email} · <span className="font-mono font-bold">{user.role}</span>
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

        {/* Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`min-h-[36px] rounded-lg transition ${
              mode === 'signin' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setEmail('');
              setPassword('');
              setError(null);
            }}
            className={`min-h-[36px] rounded-lg transition ${
              mode === 'signup' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        {mode === 'signin' ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                doLogin(email, password);
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <label className="block">
                <span className="font-medium text-slate-700">Work Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
                />
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Password</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
                />
              </label>
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {info}
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="min-h-[42px] w-full rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
              >
                {loading ? 'Signing in…' : 'Sign In with JWT'}
              </button>
              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setError(null); setInfo(null); }}
                  className="font-medium text-blue-700 hover:underline"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('invite'); setError(null); setInfo(null); }}
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                >
                  Have an invite token?
                </button>
              </div>
            </form>

            {demoMode && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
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
            )}
          </>
        ) : mode === 'forgot' ? (
          <form
            onSubmit={(e) => { e.preventDefault(); doForgot(); }}
            className="mt-4 space-y-3 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <Mail className="h-4 w-4 text-blue-700" /> Reset Password
            </div>
            <label className="block">
              <span className="font-medium text-slate-700">Work Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
              />
            </label>
            {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>}
            {info && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">{info}</div>}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[40px] w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              {loading ? 'Sending…' : 'Send Reset Link'}
            </button>
            <button type="button" onClick={() => setMode('reset')} className="w-full text-center text-[11px] font-medium text-slate-600 hover:underline">
              Already have a reset token? Enter it here
            </button>
          </form>
        ) : mode === 'reset' ? (
          <form
            onSubmit={(e) => { e.preventDefault(); doReset(); }}
            className="mt-4 space-y-3 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <KeyRound className="h-4 w-4 text-blue-700" /> Set New Password
            </div>
            <label className="block">
              <span className="font-medium text-slate-700">Reset Token</span>
              <input
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="rst_..."
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">New Password (min 8 chars)</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </label>
            {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[40px] w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              {loading ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        ) : mode === 'invite' ? (
          <form
            onSubmit={(e) => { e.preventDefault(); doAcceptInvite(); }}
            className="mt-4 space-y-3 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Accept Mill Team Invite
            </div>
            <label className="block">
              <span className="font-medium text-slate-700">Invite Token</span>
              <input
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="inv_..."
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Your Name (optional)</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Confirm full name"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Set Password (min 8 chars)</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </label>
            {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[40px] w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              {loading ? 'Activating…' : 'Activate Account & Sign In'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              doSignup();
            }}
            className="mt-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAccountType('organization')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-semibold transition ${
                  accountType === 'organization'
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <Building2 className="h-4 w-4" />
                Organization / Mill
              </button>
              <button
                type="button"
                onClick={() => setAccountType('individual')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-semibold transition ${
                  accountType === 'individual'
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <User className="h-4 w-4" />
                Individual
              </button>
            </div>

            {accountType === 'organization' && (
              <label className="block">
                <span className="font-medium text-slate-700">Mill / Organization Name</span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Arvind Knitwear Unit 3"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
                />
              </label>
            )}

            <label className="block">
              <span className="font-medium text-slate-700">Full Name</span>
              <input
                type="text"
                required
                placeholder="e.g. Rajesh Verma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Email</span>
              <input
                type="email"
                required
                placeholder="rajesh@mill.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Password (min 8 chars)</span>
              <input
                type="password"
                required
                minLength={8}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-blue-500 focus:bg-white"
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
              className="min-h-[42px] w-full rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-40"
            >
              {loading ? 'Creating workspace…' : 'Create Free Account (+100 Credits)'}
            </button>
            <p className="text-center text-[11px] text-slate-500">
              By creating an account, you acknowledge our{' '}
              <a
                href="/legal"
                onClick={() => onClose()}
                className="font-medium text-blue-700 underline underline-offset-2 hover:text-blue-800"
              >
                Terms of Service &amp; India DPDP Privacy Notice
              </a>
              .
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
