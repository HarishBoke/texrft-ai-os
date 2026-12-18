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
  ChevronDown,
  ChevronRight,
  PanelLeft,
  Play,
  X,
  Scale,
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
const LegalPrivacy = lazy(() => import('./pages/LegalPrivacy').then((m) => ({ default: m.LegalPrivacy })));

const NAV_GROUPS = [
  {
    title: 'Command',
    items: [{ path: '/', label: 'Season & RFT Board', icon: LayoutDashboard }],
  },
  {
    title: 'Mill & Quality',
    items: [
      { path: '/dyeing', label: 'Dye-House Shade RFT', icon: Droplets },
      { path: '/vision', label: '4-Point Vision QC', icon: Eye },
      { path: '/floor', label: 'Shop Floor & DHU', icon: Activity },
      { path: '/floor-sme', label: 'Mill Floor SME & Lab', icon: FlaskConical },
      { path: '/telemetry', label: 'Live Machine Stream', icon: Radio },
    ],
  },
  {
    title: 'Orders & Supply',
    items: [
      { path: '/tna', label: 'TNA & Material Cover', icon: Calendar },
      { path: '/dispatch', label: 'BOM & AQL Dispatch', icon: Truck },
    ],
  },
  {
    title: 'AI & Platform',
    items: [
      { path: '/ai', label: 'AI Workforce', icon: Bot },
      { path: '/api-mcp', label: 'REST API & MCP', icon: Terminal },
      { path: '/integrations', label: 'Integrations & Edge', icon: Cable },
      { path: '/governance', label: 'Governance & Audit', icon: ShieldCheck },
      { path: '/billing', label: 'Plans & Credits', icon: CreditCard },
      { path: '/docs', label: 'Docs & PWA Guide', icon: BookOpen },
      { path: '/legal', label: 'Terms & DPDP Privacy', icon: Scale },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    Command: true,
    'Mill & Quality': true,
    'Orders & Supply': true,
    'AI & Platform': true,
  });
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => getStoredUser());
  const [syncing, setSyncing] = useState(false);
  const [agentBanner, setAgentBanner] = useState<string | null>(null);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    setMobileMenuOpen(false);
    const grp = NAV_GROUPS.find((g) => g.items.some((i) => i.path === path));
    if (grp) {
      setOpenGroups((prev) => ({ ...prev, [grp.title]: true }));
    }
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
      setTimeout(() => setAgentBanner(null), 6000);
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('invite') || p.get('reset')) {
      setAuthOpen(true);
    }
  }, []);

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
      ...NAV_GROUPS.flatMap((g) =>
        g.items.map((n) => ({
          id: `nav-${n.path}`,
          label: n.label,
          group: g.title,
          hint: n.path,
          onSelect: () => navigate(n.path),
        }))
      ),
      {
        id: 'act-copilot',
        label: 'Open Ask TexRFT AI Copilot',
        group: 'AI Action',
        hint: 'Natural-language RFT Q&A',
        onSelect: () => setCopilotOpen(true),
      },
      {
        id: 'act-auth',
        label: 'Switch Mill Role / Create Account',
        group: 'Security',
        hint: 'RBAC Sign In & Multi-Tenant Signup',
        onSelect: () => setAuthOpen(true),
      },
    ],
    [navigate]
  );

  const badgeFor = (path: string): number | null => {
    if (!overview) return null;
    if (path === '/') return overview.kpis.pending_approvals_count || null;
    if (path === '/tna') return overview.kpis.overdue_style_count || null;
    if (path === '/dispatch') return overview.kpis.dispatches_due_week || null;
    return null;
  };

  const currentNav = NAV_ITEMS.find((n) => n.path === route) ?? NAV_ITEMS[0];
  const currentGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.path === route)) ?? NAV_GROUPS[0];
  const nowLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date());

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6FA] text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      <div className="flex flex-1">
        {/* Sleek Left Navigation Rail — 64px Icon-First by default, 1-click expandable to full labels */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200/75 bg-[#FCFCFE] pb-9 transition-all duration-200 lg:flex ${
            sidebarExpanded ? 'w-60' : 'w-16'
          }`}
        >
          <div
            className={`flex h-14 items-center border-b border-slate-200/60 ${
              sidebarExpanded ? 'justify-between px-4' : 'justify-center px-2'
            }`}
          >
            <button
              type="button"
              onClick={() => navigate('/')}
              title="TexRFT AI · Season & RFT Board"
              className="flex items-center gap-2.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-blue-700 shadow-2xs">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
                  <path d="M4 8h16M4 16h16M8 4v16M16 4v16" strokeOpacity="0.3" />
                  <path d="M6 12.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              {sidebarExpanded && (
                <div className="text-left leading-tight">
                  <div className="text-sm font-semibold tracking-tight text-slate-900">TexRFT AI</div>
                  <div className="text-[10px] text-slate-500">Right-First-Time OS</div>
                </div>
              )}
            </button>
          </div>

          <nav
            aria-label="Primary sidebar navigation"
            className={`flex-1 overflow-y-auto py-3 ${sidebarExpanded ? 'space-y-4 px-3' : 'space-y-1 px-2'}`}
          >
            {sidebarExpanded
              ? NAV_GROUPS.map((group) => {
                  const isOpen = !!openGroups[group.title];
                  return (
                    <div key={group.title}>
                      <button
                        type="button"
                        onClick={() => setOpenGroups((prev) => ({ ...prev, [group.title]: !prev[group.title] }))}
                        aria-expanded={isOpen}
                        className="mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase transition hover:text-slate-800"
                      >
                        <span>{group.title}</span>
                        {isOpen ? <ChevronDown className="h-3 w-3 text-slate-400" /> : <ChevronRight className="h-3 w-3 text-slate-400" />}
                      </button>
                      {isOpen && (
                        <div className="space-y-0.5">
                          {group.items.map((item) => {
                            const Icon = item.icon;
                            const active = route === item.path;
                            const badge = badgeFor(item.path);
                            return (
                              <button
                                key={item.path}
                                type="button"
                                onClick={() => navigate(item.path)}
                                aria-current={active ? 'page' : undefined}
                                className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                                  active
                                    ? 'bg-blue-50/90 text-blue-700'
                                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                                }`}
                              >
                                <span className="flex items-center gap-2.5 truncate">
                                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                                  <span className="truncate">{item.label}</span>
                                </span>
                                {badge !== null && (
                                  <span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                    {badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              : NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.path;
                  const badge = badgeFor(item.path);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => navigate(item.path)}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl transition ${
                        active
                          ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/70'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px]" />
                      {badge !== null && (
                        <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[9px] font-semibold text-slate-700 ring-1 ring-slate-200">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
          </nav>

          <div className="border-t border-slate-200/60 p-2.5">
            <button
              type="button"
              onClick={() => setSidebarExpanded((v) => !v)}
              title={sidebarExpanded ? 'Compact icon rail' : 'Expand sidebar labels'}
              aria-label={sidebarExpanded ? 'Compact icon rail' : 'Expand sidebar labels'}
              className="flex min-h-[36px] w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <PanelLeft className="h-4 w-4 shrink-0" />
              {sidebarExpanded && <span>Compact rail</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Whisper-Quiet Seamless Top Bar (matches reference canvas) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/70 bg-[#F5F6FA]/95 px-4 backdrop-blur-md sm:px-7">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-700 lg:hidden">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
                  <path d="M4 8h16M4 16h16M8 4v16M16 4v16" strokeOpacity="0.3" />
                  <path d="M6 12.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="flex min-w-0 items-baseline gap-2 truncate">
                <span className="truncate text-[13px] font-semibold text-slate-900">
                  {overview?.plant.name ?? 'Tapti Precision Textiles'}
                </span>
                <span className="hidden shrink-0 text-xs text-slate-500 sm:inline">
                  {overview?.plant.location ?? 'Surat, GJ'}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-slate-500 xl:inline">
                Today, {nowLabel}
              </span>

              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 md:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>

              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                aria-label="Search workspaces and actions"
                className="hidden h-8 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 lg:inline-flex"
              >
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <kbd className="font-mono text-[10px] text-slate-500">⌘K</kbd>
              </button>

              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                aria-label="Open Ask TexRFT AI Copilot"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#E9EEFF] px-3 text-xs font-semibold text-blue-800 transition hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Ask AI</span>
                <span className="hidden sm:inline">Ask TexRFT</span>
              </button>

              <button
                type="button"
                onClick={quickRunShadeAgent}
                disabled={syncing}
                className="hidden h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200/80 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 md:inline-flex"
              >
                <Play className="h-3 w-3 text-slate-600" />
                <span>Run agent</span>
              </button>

              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                aria-label="Sign in or switch mill role"
                className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition ${
                  authUser
                    ? 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                    : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Lock className="h-3 w-3 shrink-0 text-slate-500" />
                <span className="sm:hidden">{authUser ? authUser.name.split(' ')[0] : 'Sign in'}</span>
                <span className="hidden sm:inline">
                  {authUser ? `${authUser.name.split(' ')[0]} · ${authUser.role}` : 'Sign in'}
                </span>
              </button>

              <button
                type="button"
                onClick={refreshOverview}
                title="Refresh live data"
                aria-label="Refresh live data"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-blue-700' : ''}`} />
              </button>
            </div>
          </header>

          {/* Mobile / Tablet Quick Horizontal Section Strip */}
          <nav
            aria-label="Quick sections"
            className="flex gap-1.5 overflow-x-auto border-b border-slate-200/80 bg-white px-3 py-2 lg:hidden"
          >
            {NAV_ITEMS.map((item) => {
              const active = route === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {agentBanner && (
            <div className="flex items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 sm:px-8">
              <span>{agentBanner}</span>
              <button
                type="button"
                onClick={() => setAgentBanner(null)}
                aria-label="Dismiss agent message"
                className="rounded-md p-1 text-blue-700 hover:bg-blue-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Spacious Routed Content */}
          <main id="main-content" className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-5 pb-24 sm:px-7 sm:py-6 lg:pb-14">
            <Suspense
              fallback={
                <div className="space-y-5 py-6">
                  <div className="h-8 w-64 animate-pulse rounded-xl bg-slate-200" />
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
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
              ) : route === '/legal' ? (
                <LegalPrivacy onRequireAuth={() => setAuthOpen(true)} />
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
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open all workspaces and quick search"
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-slate-600 transition hover:text-slate-900"
        >
          <Grid className="h-4.5 w-4.5 text-slate-500" />
          <span>More</span>
        </button>
      </nav>

      {/* User-Friendly Mobile Workspace Drawer */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All Workspaces"
          className="fixed inset-0 z-50 flex items-end bg-slate-900/45 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="pb-safe max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="text-sm font-bold text-slate-900">All Workspaces</div>
                <div className="text-xs text-slate-500">Choose a mill module or platform tool</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close workspace menu"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl bg-slate-100 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-5">
              {NAV_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    {group.title}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = route === item.path;
                      return (
                        <button
                          key={item.path}
                          type="button"
                          onClick={() => navigate(item.path)}
                          className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <CopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <AuthModal
        open={authOpen}
        user={authUser}
        onClose={() => setAuthOpen(false)}
        onAuthChange={setAuthUser}
      />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />

      {/* Subtle Bottom Live Factory Pulse Bar (desktop) */}
      <footer className="fixed right-0 bottom-0 left-0 z-20 hidden h-8 items-center overflow-hidden border-t border-slate-200/75 bg-white/95 text-[11px] text-slate-600 backdrop-blur-xs lg:flex">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-200/75 bg-white px-3.5 font-medium text-slate-800">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          Live
        </div>
        <div className="overflow-hidden whitespace-nowrap">
          <div className="animate-ticker gap-10 px-4">
            {[...(overview?.factory_pulse ?? []), ...(overview?.factory_pulse ?? [])].map(
              (ev, idx) => (
                <span key={`${ev.id}-${idx}`} className="inline-flex items-center gap-1.5">
                  <span className="font-semibold text-slate-800">{ev.actor}</span>
                  <span>{ev.message}</span>
                </span>
              )
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
