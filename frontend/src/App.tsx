import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Droplets,
  Eye,
  Activity,
  Calendar,
  Truck,
  Bot,
  Terminal,
  Sparkles,
  Play,
  RefreshCw,
  ShieldCheck,
  Lock,
  FlaskConical,
  Cable,
  Search,
  Radio,
  BookOpen,
  Grid,
  CreditCard,
} from 'lucide-react';
import { api, getStoredUser, type AuthUser } from './api/client';
import type { OverviewResponse } from './types';
import { CopilotDrawer } from './components/CopilotDrawer';
import { AuthModal } from './components/AuthModal';
import { CommandPalette } from './components/CommandPalette';

const SeasonBoard = lazy(() => import('./pages/SeasonBoard').then((m) => ({ default: m.SeasonBoard })));
const DyeHouseRft = lazy(() => import('./pages/DyeHouseRft').then((m) => ({ default: m.DyeHouseRft })));
const VisionInspection = lazy(() => import('./pages/VisionInspection').then((m) => ({ default: m.VisionInspection })));
const ShopFloor = lazy(() => import('./pages/ShopFloor').then((m) => ({ default: m.ShopFloor })));
const TnaMaterials = lazy(() => import('./pages/TnaMaterials').then((m) => ({ default: m.TnaMaterials })));
const DispatchAql = lazy(() => import('./pages/DispatchAql').then((m) => ({ default: m.DispatchAql })));
const AiWorkforce = lazy(() => import('./pages/AiWorkforce').then((m) => ({ default: m.AiWorkforce })));
const ApiMcpHub = lazy(() => import('./pages/ApiMcpHub').then((m) => ({ default: m.ApiMcpHub })));
const GovernanceAdmin = lazy(() => import('./pages/GovernanceAdmin').then((m) => ({ default: m.GovernanceAdmin })));
const FloorSmeLab = lazy(() => import('./pages/FloorSmeLab').then((m) => ({ default: m.FloorSmeLab })));
const IntegrationsOps = lazy(() => import('./pages/IntegrationsOps').then((m) => ({ default: m.IntegrationsOps })));
const LiveTelemetry = lazy(() => import('./pages/LiveTelemetry').then((m) => ({ default: m.LiveTelemetry })));
const DocsPortal = lazy(() => import('./pages/DocsPortal').then((m) => ({ default: m.DocsPortal })));
const BillingPlans = lazy(() => import('./pages/BillingPlans').then((m) => ({ default: m.BillingPlans })));

const NAV_ITEMS = [
  { path: '/', label: 'Season & RFT Board', icon: LayoutDashboard },
  { path: '/dyeing', label: 'Dye-House Shade RFT', icon: Droplets },
  { path: '/vision', label: '4-Point Vision QC', icon: Eye },
  { path: '/floor', label: 'Shop Floor & DHU', icon: Activity },
  { path: '/floor-sme', label: 'Mill Floor SME & Lab', icon: FlaskConical },
  { path: '/telemetry', label: 'Live Machine Stream', icon: Radio },
  { path: '/tna', label: 'TNA & Material Cover', icon: Calendar },
  { path: '/dispatch', label: 'BOM & AQL Dispatch', icon: Truck },
  { path: '/ai', label: 'AI Workforce', icon: Bot },
  { path: '/api-mcp', label: 'REST API & MCP', icon: Terminal },
  { path: '/integrations', label: 'Integrations & Edge', icon: Cable },
  { path: '/governance', label: 'Governance & Audit', icon: ShieldCheck },
  { path: '/billing', label: 'Plans & Credits', icon: CreditCard },
  { path: '/docs', label: 'Docs & PWA Guide', icon: BookOpen },
];

const MOBILE_BOTTOM_TABS = [
  { path: '/', label: 'Board', icon: LayoutDashboard },
  { path: '/floor-sme', label: 'Floor SME', icon: FlaskConical },
  { path: '/telemetry', label: 'Live PLC', icon: Radio },
  { path: '/docs', label: 'Docs', icon: BookOpen },
];

export default function App() {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => getStoredUser());
  const [syncing, setSyncing] = useState(false);
  const [agentBanner, setAgentBanner] = useState<string | null>(null);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshOverview = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await api.getOverview();
      setOverview(res);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const commandItems = useMemo(
    () => [
      ...NAV_ITEMS.map((n) => ({
        id: `nav-${n.path}`,
        label: n.label,
        group: 'Workspace',
        hint: n.path,
        onSelect: () => navigate(n.path),
      })),
      {
        id: 'act-copilot',
        label: 'Open Ask TexRFT AI Copilot',
        group: 'AI Action',
        hint: 'Natural-language RFT Q&A',
        onSelect: () => setCopilotOpen(true),
      },
      {
        id: 'act-auth',
        label: 'Switch Mill Role / Sign In (RBAC)',
        group: 'Security',
        hint: 'Owner, Master Dyer, QC Lead, Supervisor, Merchandiser',
        onSelect: () => setAuthOpen(true),
      },
    ],
    [navigate]
  );

  async function quickRunShadeAgent() {
    setSyncing(true);
    try {
      const res = await api.runAgent('agent-shade');
      setAgentBanner(`${res.agent_name}: ${res.summary}`);
      await refreshOverview();
      setTimeout(() => setAgentBanner(null), 6000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAgentBanner(msg);
      if (msg.toLowerCase().includes('authentication required')) setAuthOpen(true);
    } finally {
      setSyncing(false);
    }
  }

  const badgeFor = (path: string): number | null => {
    if (!overview) return null;
    if (path === '/') return overview.kpis.pending_approvals_count || null;
    if (path === '/tna') return overview.kpis.overdue_style_count || null;
    if (path === '/dispatch') return overview.kpis.dispatches_due_week || null;
    return null;
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8FB] text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>
      <div className="flex flex-1">
        {/* Left Navigation Rail */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
          <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white shadow-xs">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path d="M4 8h16M4 16h16M8 4v16M16 4v16" strokeOpacity="0.35" />
                <path d="M6 12.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-slate-900">
                TexRFT
                <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700">
                  AI
                </span>
              </div>
              <div className="text-[10px] text-slate-400">Right-First-Time OS</div>
            </div>
          </div>

          <nav aria-label="Primary sidebar navigation" className="flex-1 space-y-1 overflow-y-auto p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = route === item.path;
              const badge = badgeFor(item.path);
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-blue-50 font-semibold text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                    {item.label}
                  </span>
                  {badge !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        active ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500">
            <div className="font-semibold text-slate-800">FastAPI + MCP Live</div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              REST /api/v1 · MCP /mcp
            </div>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Persistent Top Bar */}
          <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-xs sm:gap-3 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white shadow-xs lg:hidden">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M4 8h16M4 16h16M8 4v16M16 4v16" strokeOpacity="0.35" />
                  <path d="M6 12.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                  {overview?.plant.name ?? 'Tapti Precision Textiles & Garments'}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  <span>{overview?.plant.location ?? 'Surat, GJ'}</span>
                  <span className="hidden sm:inline">
                    {' · '}
                    {overview?.plant.shift ?? 'Shift A · Live Telemetry'}
                  </span>
                </div>
              </div>
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 md:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                onClick={() => setCmdOpen(true)}
                aria-label="Open Quick Command Palette"
                className="hidden min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 lg:inline-flex"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Quick Jump</span>
                <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 ring-1 ring-slate-200">
                  ⌘K
                </kbd>
              </button>
              <button
                onClick={() => setAuthOpen(true)}
                aria-label="Sign in or switch mill role"
                className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  authUser
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">
                  {authUser ? authUser.name.split(' ')[0] : 'Sign In'}
                </span>
                <span className="hidden sm:inline">
                  {authUser ? `${authUser.name.split(' ')[0]} · ${authUser.role}` : 'Sign In (RBAC)'}
                </span>
              </button>
              <button
                onClick={() => setCopilotOpen(true)}
                aria-label="Open Ask TexRFT AI Copilot"
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 sm:px-3"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Ask AI</span>
                <span className="hidden sm:inline">Ask TexRFT</span>
              </button>
              <button
                onClick={quickRunShadeAgent}
                disabled={syncing}
                className="hidden min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 md:inline-flex"
              >
                <Play className="h-3.5 w-3.5 text-blue-700" />
                Run RFT Agent
              </button>
              <button
                onClick={refreshOverview}
                title="Sync live telemetry"
                aria-label="Sync live telemetry"
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin text-blue-600' : ''}`} />
              </button>
            </div>
          </header>

          {/* Mobile Horizontal Nav */}
          <nav
            aria-label="Primary sections"
            className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                aria-current={route === item.path ? 'page' : undefined}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  route === item.path
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {agentBanner && (
            <div className="border-b border-blue-200 bg-blue-50 px-6 py-2 text-xs font-medium text-blue-800">
              {agentBanner}
            </div>
          )}

          {/* Routed Page */}
          <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 p-4 pb-28 sm:p-6 lg:pb-16">
            <Suspense
              fallback={
                <div className="space-y-4 py-6">
                  <div className="h-7 w-64 animate-pulse rounded-lg bg-slate-200" />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
                    ))}
                  </div>
                </div>
              }
            >
            {route === '/dyeing' ? (
              <DyeHouseRft onGlobalRefresh={refreshOverview} onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/vision' ? (
              <VisionInspection onGlobalRefresh={refreshOverview} />
            ) : route === '/floor' ? (
              <ShopFloor onGlobalRefresh={refreshOverview} />
            ) : route === '/floor-sme' ? (
              <FloorSmeLab onGlobalRefresh={refreshOverview} onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/telemetry' ? (
              <LiveTelemetry onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/tna' ? (
              <TnaMaterials onGlobalRefresh={refreshOverview} />
            ) : route === '/dispatch' ? (
              <DispatchAql onGlobalRefresh={refreshOverview} />
            ) : route === '/ai' ? (
              <AiWorkforce onGlobalRefresh={refreshOverview} />
            ) : route === '/api-mcp' ? (
              <ApiMcpHub />
            ) : route === '/integrations' ? (
              <IntegrationsOps onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/governance' ? (
              <GovernanceAdmin onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/billing' ? (
              <BillingPlans onRequireAuth={() => setAuthOpen(true)} />
            ) : route === '/docs' ? (
              <DocsPortal onNavigate={navigate} />
            ) : (
              <SeasonBoard
                data={overview}
                onRefresh={refreshOverview}
                onNavigate={navigate}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}
            </Suspense>
          </main>
        </div>
      </div>

      {/* PWA Mobile Bottom Navigation Bar (Thumb-Zone, WCAG 44px Targets) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 px-1 pt-1.5 backdrop-blur-md lg:hidden"
      >
        {MOBILE_BOTTOM_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = route === tab.path;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition ${
                active ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4.5 w-4.5 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          aria-label="Open all workspaces and quick search"
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-slate-600 transition hover:text-slate-900"
        >
          <Grid className="h-4.5 w-4.5 text-slate-500" />
          <span>More</span>
        </button>
      </nav>

      {/* Pinned Bottom Live Factory Ticker */}
      <footer className="fixed right-0 bottom-0 left-0 z-20 flex h-8 items-center overflow-hidden border-t border-slate-200 bg-white/95 text-[11px] text-slate-600 backdrop-blur-xs">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-200 bg-white px-3 font-semibold text-emerald-700">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          Live RFT
        </div>
        <div className="overflow-hidden whitespace-nowrap">
          <div className="animate-ticker gap-10 px-4">
            {[...(overview?.factory_pulse ?? []), ...(overview?.factory_pulse ?? [])].map(
              (ev, idx) => (
                <span key={`${ev.id}-${idx}`} className="inline-flex items-center gap-2">
                  <span className="font-semibold text-blue-700">[{ev.actor}]</span>
                  <span>{ev.message}</span>
                </span>
              )
            )}
          </div>
        </div>
      </footer>

      <CopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <AuthModal
        open={authOpen}
        user={authUser}
        onClose={() => setAuthOpen(false)}
        onAuthChange={setAuthUser}
      />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />
    </div>
  );
}
