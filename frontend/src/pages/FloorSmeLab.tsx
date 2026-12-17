import { useCallback, useEffect, useState } from 'react';
import {
  GitBranch,
  FlaskConical,
  Scissors,
  TrafficCone,
  Search,
  ShieldAlert,
  CheckCircle2,
  WifiOff,
  RefreshCw,
  Languages,
} from 'lucide-react';
import { api } from '../api/client';

type FloorLang = 'en' | 'hi' | 'gu' | 'ta';

const LABELS: Record<FloorLang, Record<string, string>> = {
  en: {
    eyebrow: 'PHASE 1 · MILL FLOOR SME & LAB',
    title: 'Lot Genealogy, Lab-Dips, Shade Banding & 7-Pc Traffic-Light QC',
    subtitle:
      'End-to-end yarn-to-carton traceability, D65/TL84/CWF metamerism checks, water hardness gate, C-S-C cut release, and offline-ready 7-piece roving audits.',
    tabGenealogy: 'Lot Genealogy',
    tabLab: 'Lab-Dip & Water',
    tabCut: 'Shade & Shrinkage',
    tabTls: '7-Pc Traffic Light',
    green: 'GREEN · 0 Defects',
    yellow: 'YELLOW · 1 Defect (Coach)',
    red: 'RED · 2+ Defects (STOP)',
    logAudit: 'Log 7-Piece Audit',
  },
  hi: {
    eyebrow: 'चरण 1 · मिल फ्लोर एसएमई और लैब',
    title: 'लॉट ट्रेसबिलिटी, लैब-डिप, शेड बैंडिंग और 7-पीस ट्रैफिक-लाइट QC',
    subtitle:
      'यार्न से कार्टन तक ट्रेसबिलिटी, D65/TL84 मेटामेरिज़्म जांच, पानी की कठोरता गेट, और ऑफलाइन-रेडी 7-पीस रोविंग ऑडिट।',
    tabGenealogy: 'लॉट ट्रेसबिलिटी',
    tabLab: 'लैब-डिप और पानी',
    tabCut: 'शेड और श्रिंकेज',
    tabTls: '7-पीस ट्रैफिक लाइट',
    green: 'हरा · 0 दोष',
    yellow: 'पीला · 1 दोष (कोचिंग)',
    red: 'लाल · 2+ दोष (रोकें)',
    logAudit: '7-पीस ऑडिट दर्ज करें',
  },
  gu: {
    eyebrow: 'તબક્કો 1 · મિલ ફ્લોર SME અને લેબ',
    title: 'લોટ ટ્રેસેબિલિટી, લેબ-ડિપ, શેડ બેન્ડિંગ અને 7-પીસ ટ્રાફિક-લાઇટ QC',
    subtitle:
      'યાર્ન થી કાર્ટન ટ્રેસેબિલિટી, D65/TL84 મેટામેરિઝમ ચેક, પાણીની કઠોરતા ગેટ અને ઓફલાઇન-રેડી 7-પીસ ઓડિટ.',
    tabGenealogy: 'લોટ ટ્રેસેબિલિટી',
    tabLab: 'લેબ-ડિપ અને પાણી',
    tabCut: 'શેડ અને શ્રિંકેજ',
    tabTls: '7-પીસ ટ્રાફિક લાઇટ',
    green: 'લીલો · 0 ખામી',
    yellow: 'પીળો · 1 ખામી (માર્ગદર્શન)',
    red: 'લાલ · 2+ ખામી (રોકો)',
    logAudit: '7-પીસ ઓડિટ નોંધો',
  },
  ta: {
    eyebrow: 'கட்டம் 1 · மில் ஃப்ளோர் SME & ஆய்வகம்',
    title: 'லாட் டிரேஸபிலிட்டி, லேப்-டிப், ஷேட் பேண்டிங் & 7-பீஸ் டிராஃபிக்-லைட் QC',
    subtitle:
      'நூல் முதல் கார்டன் வரை டிரேஸபிலிட்டி, D65/TL84 மெட்டாமெரிசம் சோதனை, நீர் கடினத்தன்மை மற்றும் ஆஃப்லைன் 7-பீஸ் ஆடிட்.',
    tabGenealogy: 'லாட் டிரேஸபிலிட்டி',
    tabLab: 'லேப்-டிப் & நீர்',
    tabCut: 'ஷேட் & சுருக்கம்',
    tabTls: '7-பீஸ் டிராஃபிக் லைட்',
    green: 'பச்சை · 0 குறை',
    yellow: 'மஞ்சள் · 1 குறை (பயிற்சி)',
    red: 'சிவப்பு · 2+ குறை (நிறுத்து)',
    logAudit: '7-பீஸ் ஆடிட் பதிவு',
  },
};

const OFFLINE_QUEUE_KEY = 'texrft_offline_tls_queue';

interface OfflineAudit {
  client_offline_id: string;
  line_id: string;
  operator_name: string;
  operation_name: string;
  style_code: string;
  pieces_checked: number;
  defects_found: number;
  defect_notes: string;
}

interface FloorSmeData {
  kpis: {
    tracked_lots: number;
    quarantined_lots: number;
    metamerism_alerts: number;
    blocked_cut_rolls: number;
    tls_red: number;
    tls_yellow: number;
    tls_green: number;
    compliance_pass_pct: number;
  };
  genealogy: Array<Record<string, string>>;
  lab_dips: Array<Record<string, unknown>>;
  process_logs: Array<Record<string, unknown>>;
  release_gates: Array<Record<string, unknown>>;
  traffic_light: Array<Record<string, unknown>>;
  compliance_tests: Array<Record<string, string>>;
}

interface Props {
  onGlobalRefresh: () => void;
  onRequireAuth: () => void;
}

export function FloorSmeLab({ onGlobalRefresh, onRequireAuth }: Props) {
  const [lang, setLang] = useState<FloorLang>('en');
  const [tab, setTab] = useState<'genealogy' | 'lab' | 'cut' | 'tls'>('genealogy');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<FloorSmeData | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineAudit[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  // 7-Piece Traffic Light Form
  const [tlsForm, setTlsForm] = useState({
    line_id: 'L-STITCH-2',
    operator_name: 'Suresh Makwana',
    operation_name: 'Hot-Melt Seam Taping',
    style_code: 'RS-22',
    defects_found: 0,
    defect_notes: '',
  });

  // Water Process Check Form
  const [waterForm, setWaterForm] = useState({
    batch_id: 'DB-4091',
    water_hardness_ppm: 32,
    tds_ppm: 210,
    bath_ph: 10.6,
    liquor_ratio: 7.5,
    steam_bar: 4.8,
    temp_peak_c: 60.0,
  });

  const t = LABELS[lang];

  const load = useCallback(async (q?: string) => {
    try {
      const res = (await api.getFloorSme(q)) as unknown as FloorSmeData;
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function persistQueue(next: OfflineAudit[]) {
    setOfflineQueue(next);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  }

  async function handleQuarantine(lotId: string) {
    setErr(null);
    try {
      const res = await api.quarantineLot(
        lotId,
        'Yarn lot shade/shrinkage variance isolated on floor',
        true
      );
      setMsg(`Quarantined ${res.affected_lots} lot(s) under ${res.yarn_lot_id}.`);
      await load(search);
      onGlobalRefresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleLabDipDecision(id: string, status: 'approved' | 'rejected') {
    setErr(null);
    try {
      await api.decideLabDip(id, status);
      setMsg(`Lab-Dip ${id} marked ${status.toUpperCase()} (bulk recipe ${status === 'approved' ? 'locked' : 'unlocked'}).`);
      await load(search);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleLogWaterGate(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await api.createProcessCheck(waterForm);
      setMsg(`Water & Process Gate logged for ${waterForm.batch_id}: ${String(res.process_log.gate_status)}`);
      await load(search);
      onGlobalRefresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleSyncMarker(gateId: string) {
    setErr(null);
    try {
      await api.syncMarkerRelease(gateId);
      setMsg(`CAD shrinkage allowance synced — roll ${gateId} released for cutting.`);
      await load(search);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  async function handleSubmitTls(e: React.FormEvent, forceOffline = false) {
    e.preventDefault();
    setErr(null);
    const item: OfflineAudit = {
      ...tlsForm,
      pieces_checked: 7,
      client_offline_id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
    if (forceOffline || !navigator.onLine) {
      persistQueue([...offlineQueue, item]);
      setMsg('Saved 7-piece audit to local Offline Queue — will sync automatically when Wi-Fi returns.');
      return;
    }
    try {
      const res = await api.logTrafficLight(item as unknown as Record<string, unknown>);
      setMsg(`Logged 7-Piece Audit: ${String(res.audit.light)} — ${String(res.audit.action_required)}`);
      setTlsForm((prev) => ({ ...prev, defect_notes: '' }));
      await load(search);
      onGlobalRefresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (m.toLowerCase().includes('authentication required') || m.toLowerCase().includes('not authorized')) {
        setErr(m);
        if (m.toLowerCase().includes('authentication required')) onRequireAuth();
      } else {
        persistQueue([...offlineQueue, item]);
        setMsg('Network unreachable — audit safely queued offline.');
      }
    }
  }

  async function syncOfflineQueue() {
    if (offlineQueue.length === 0) return;
    setErr(null);
    const remaining: OfflineAudit[] = [];
    let synced = 0;
    for (const item of offlineQueue) {
      try {
        await api.logTrafficLight(item as unknown as Record<string, unknown>);
        synced += 1;
      } catch (e) {
        remaining.push(item);
        const m = e instanceof Error ? e.message : String(e);
        setErr(m);
        if (m.toLowerCase().includes('authentication required')) onRequireAuth();
        break;
      }
    }
    persistQueue(remaining);
    if (synced > 0) {
      setMsg(`Synced ${synced} offline 7-piece audit(s) idempotently to the mill server.`);
      await load(search);
      onGlobalRefresh();
    }
  }

  if (!data) {
    return <div className="p-6 text-sm text-slate-500">Loading Mill Floor SME &amp; Lab telemetry…</div>;
  }

  return (
    <div className="space-y-5">
      {/* Header + Language Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-blue-700 uppercase">
            {t.eyebrow}
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {t.title}
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-slate-600 sm:text-sm">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Floor Language">
          <Languages className="h-4 w-4 text-slate-400" />
          {(
            [
              ['en', 'EN'],
              ['hi', 'हिंदी'],
              ['gu', 'ગુજરાતી'],
              ['ta', 'தமிழ்'],
            ] as const
          ).map(([code, label]) => (
            <button
              key={code}
              onClick={() => setLang(code)}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                lang === code
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Offline Queue Banner */}
      {offlineQueue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span className="flex items-center gap-2 font-semibold">
            <WifiOff className="h-4 w-4" />
            {offlineQueue.length} offline 7-piece audit(s) queued on this device
          </span>
          <button
            onClick={syncOfflineQueue}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Now
          </button>
        </div>
      )}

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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Tracked Yarn→Carton Lots</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">{data.kpis.tracked_lots}</span>
            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
              {data.kpis.quarantined_lots} hold
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Metamerism Alerts (D65/TL84)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-amber-700">{data.kpis.metamerism_alerts}</span>
            <span className="text-[11px] text-slate-500">spread &gt; 0.35</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Blocked Cut-Release Rolls</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-rose-700">{data.kpis.blocked_cut_rolls}</span>
            <span className="text-[11px] text-slate-500">C-S-C / shrinkage</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">7-Pc Traffic Light Status</div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-bold">
            <span className="rounded bg-rose-100 px-2 py-0.5 text-rose-800">{data.kpis.tls_red} RED</span>
            <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">{data.kpis.tls_yellow} YEL</span>
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">{data.kpis.tls_green} GRN</span>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ['genealogy', t.tabGenealogy, GitBranch],
            ['lab', t.tabLab, FlaskConical],
            ['cut', t.tabCut, Scissors],
            ['tls', t.tabTls, TrafficCone],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: LOT GENEALOGY */}
      {tab === 'genealogy' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              End-to-End Traceability (Yarn Lot → Greige → Dye Batch → Roll → Cut Lot → Carton)
            </h2>
            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Scan/type YL-26-4401, DB-4091…"
                  className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-8 text-xs"
                />
              </div>
              <button
                onClick={() => load(search)}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Trace
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {data.genealogy.map((g) => (
              <div
                key={g.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  g.status === 'quarantined'
                    ? 'border-rose-200 bg-rose-50/60'
                    : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono font-bold text-slate-900">
                    {g.style_code} · {g.yarn_lot_id}{' '}
                    <span className="font-sans font-normal text-slate-500">({g.yarn_supplier})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        g.status === 'quarantined'
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {g.status}
                    </span>
                    {g.status !== 'quarantined' && (
                      <button
                        onClick={() => handleQuarantine(g.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Quarantine Yarn Lot
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-700">
                  <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">Greige: {g.greige_roll_id}</span>
                  <span>→</span>
                  <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">Dye: {g.dye_batch_id}</span>
                  <span>→</span>
                  <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">Roll: {g.fabric_roll_id}</span>
                  <span>→</span>
                  <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">Cut: {g.cut_lot_id}</span>
                  <span>→</span>
                  <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">Carton: {g.carton_batch}</span>
                </div>
                {g.quarantine_reason && (
                  <div className="mt-1.5 text-[11px] font-medium text-rose-700">
                    Hold reason: {g.quarantine_reason}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: LAB-DIPS & WATER GATE */}
      {tab === 'lab' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              Multi-Illuminant Lab-Dip Submissions (D65 / TL84 / CWF)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Flags metamerism risk when illuminant ΔE spread exceeds 0.35 before bulk dyeing.
            </p>
            <div className="mt-3 space-y-2.5">
              {data.lab_dips.map((ld) => (
                <div key={String(ld.id)} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      {String(ld.style_code)} · {String(ld.shade_name)} ({String(ld.option_code)})
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        ld.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : ld.metamerism_flag
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {String(ld.status)} {ld.bulk_recipe_locked ? '· LOCKED' : ''}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">
                    <span className="rounded bg-slate-100 px-2 py-0.5">D65: ΔE {String(ld.delta_e_d65)}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">TL84: ΔE {String(ld.delta_e_tl84)}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">CWF: ΔE {String(ld.delta_e_cwf)}</span>
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        ld.metamerism_flag ? 'bg-rose-100 text-rose-800' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      Metamerism: {String(ld.metamerism_index)}
                    </span>
                  </div>
                  {ld.status !== 'approved' && (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        onClick={() => handleLabDipDecision(String(ld.id), 'approved')}
                        className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        Approve &amp; Lock Bulk Recipe
                      </button>
                      <button
                        onClick={() => handleLabDipDecision(String(ld.id), 'rejected')}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pre-Dyeing Water Hardness, TDS &amp; Bath pH Gate
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Blocks dye-jet start when water hardness &gt; 60 ppm CaCO₃ or bath pH drifts out of window.
              </p>
            </div>
            <form onSubmit={handleLogWaterGate} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-slate-600">Batch ID</span>
                <input
                  value={waterForm.batch_id}
                  onChange={(e) => setWaterForm({ ...waterForm, batch_id: e.target.value })}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-slate-600">Hardness (ppm)</span>
                <input
                  type="number"
                  value={waterForm.water_hardness_ppm}
                  onChange={(e) => setWaterForm({ ...waterForm, water_hardness_ppm: Number(e.target.value) })}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-slate-600">Bath pH</span>
                <input
                  type="number"
                  step="0.1"
                  value={waterForm.bath_ph}
                  onChange={(e) => setWaterForm({ ...waterForm, bath_ph: Number(e.target.value) })}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-blue-700 px-2.5 py-1.5 font-semibold text-white hover:bg-blue-800"
                >
                  Run Gate
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {data.process_logs.map((p) => (
                <div key={String(p.id)} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{String(p.batch_id)}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        p.gate_status === 'PASS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.gate_status === 'WARN'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {String(p.gate_status)}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-600">
                    Hardness {String(p.water_hardness_ppm)} ppm · TDS {String(p.tds_ppm)} · pH {String(p.bath_ph)} · LR 1:{String(p.liquor_ratio)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-700">{String(p.gate_notes)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SHADE BANDING & SHRINKAGE CUT-RELEASE GATE */}
      {tab === 'cut' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Center-Selvedge-Center (C-S-C) Shade Banding &amp; Shrinkage/GSM Cut-Release Gate
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Prevents left/right panel mismatch (C-S-C ΔE &gt; 0.50) and guarantees CAD marker shrinkage allowances are synced before spreading.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.release_gates.map((g) => {
              const released = g.cut_release_status === 'released';
              const blockedCsc = g.cut_release_status === 'blocked_csc';
              return (
                <div
                  key={String(g.id)}
                  className={`rounded-xl border p-3.5 text-xs ${
                    released
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : blockedCsc
                      ? 'border-rose-200 bg-rose-50/50'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {String(g.roll_code)} · {String(g.style_code)}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-800 ring-1 ring-slate-200">
                      {String(g.shade_band)} · {String(g.cut_release_status)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-700">
                    <div>C-S-C L/C: ΔE {String(g.delta_e_left_center)}</div>
                    <div>C-S-C R/C: ΔE {String(g.delta_e_right_center)}</div>
                    <div>Shrinkage: W {String(g.warp_shrinkage_pct)}% / F {String(g.weft_shrinkage_pct)}%</div>
                    <div>GSM: {String(g.gsm_actual)} / {String(g.gsm_target)}</div>
                  </div>
                  {!released && !blockedCsc && (
                    <button
                      onClick={() => handleSyncMarker(String(g.id))}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sync CAD Marker Allowance &amp; Release to Cut
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: 7-PC TRAFFIC LIGHT QC & TECHNICAL COMPLIANCE */}
      {tab === 'tls' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                7-Piece Inline Traffic-Light Roving QC (Offline-Ready)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tap 0, 1, or 2+ defects per operator every 2 hours to stop rework at the needle point.
              </p>
            </div>
            <form onSubmit={(e) => handleSubmitTls(e, false)} className="space-y-2.5 rounded-xl bg-slate-50 p-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={tlsForm.line_id}
                  onChange={(e) => setTlsForm({ ...tlsForm, line_id: e.target.value })}
                  placeholder="Line ID"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono"
                />
                <input
                  value={tlsForm.style_code}
                  onChange={(e) => setTlsForm({ ...tlsForm, style_code: e.target.value })}
                  placeholder="Style Code"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono"
                />
                <input
                  value={tlsForm.operator_name}
                  onChange={(e) => setTlsForm({ ...tlsForm, operator_name: e.target.value })}
                  placeholder="Operator Name"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                />
                <input
                  value={tlsForm.operation_name}
                  onChange={(e) => setTlsForm({ ...tlsForm, operation_name: e.target.value })}
                  placeholder="Operation"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { val: 0, label: t.green, cls: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
                  { val: 1, label: t.yellow, cls: 'border-amber-300 bg-amber-50 text-amber-900' },
                  { val: 2, label: t.red, cls: 'border-rose-300 bg-rose-50 text-rose-900' },
                ].map((opt) => (
                  <button
                    type="button"
                    key={opt.val}
                    onClick={() => setTlsForm({ ...tlsForm, defects_found: opt.val })}
                    className={`min-h-[42px] rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                      tlsForm.defects_found === opt.val
                        ? `${opt.cls} ring-2 ring-slate-900`
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <input
                value={tlsForm.defect_notes}
                onChange={(e) => setTlsForm({ ...tlsForm, defect_notes: e.target.value })}
                placeholder="Defect note (e.g., seam-tape bubble at shoulder)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800"
                >
                  {t.logAudit}
                </button>
                <button
                  type="button"
                  onClick={(e) => handleSubmitTls(e as unknown as React.FormEvent, true)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Queue Offline
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {data.traffic_light.slice(0, 6).map((a) => (
                <div key={String(a.id)} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {String(a.operator_name)} · {String(a.operation_name)} ({String(a.line_id)})
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        a.light === 'GREEN'
                          ? 'bg-emerald-100 text-emerald-800'
                          : a.light === 'YELLOW'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {String(a.light)} ({String(a.defects_found)}/{String(a.pieces_checked)})
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">{String(a.action_required)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              Buyer Technical &amp; Compliance Lab Certificates ({data.kpis.compliance_pass_pct}% Pass)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Hydrostatic Head (ISO 811), Seam-Tape Bond (ASTM D1683), Wash Fastness, Kids Needle Policy &amp; ZDHC MRSL.
            </p>
            <div className="mt-3 space-y-2.5">
              {data.compliance_tests.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {c.style_code} · {c.standard}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        c.result === 'PASS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {c.result}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-700">
                    Measured: {c.measured_value} · Spec: {c.spec_limit}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {c.category} · {c.lab_name}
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
