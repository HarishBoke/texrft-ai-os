import { useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  Copy,
  Check,
  Play,
  Radio,
  Database,
  Cpu,
  Smartphone,
  ShieldCheck,
  Terminal,
  Layers,
  ExternalLink,
  Download,
} from 'lucide-react';

interface CodeBlockProps {
  title: string;
  lang: string;
  code: string;
}

function CodeBlock({ title, lang, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors on restricted origins
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3.5 py-2">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
          <Terminal className="h-3.5 w-3.5 text-sky-400" />
          <span>{title}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 uppercase">
            {lang}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${title}`}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-700"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12px] leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface DocSection {
  id: string;
  label: string;
  badge: string;
  icon: typeof BookOpen;
  keywords: string;
}

const SECTIONS: DocSection[] = [
  {
    id: 'architecture',
    label: 'Architecture & Stack',
    badge: '01',
    icon: Layers,
    keywords: 'overview stack react fastapi sqlite postgres render independent open source architecture',
  },
  {
    id: 'machines',
    label: 'Real-Time Machine PLC',
    badge: '02',
    icon: Radio,
    keywords: 'machine plc opc-ua modbus mqtt thies fongs bruckner picanol websocket telemetry anomaly',
  },
  {
    id: 'data-eng',
    label: 'Data Engineering & Lakehouse',
    badge: '03',
    icon: Database,
    keywords: 'bronze silver gold dbt timescaledb ndjson parquet lakehouse snowflake bigquery duckdb',
  },
  {
    id: 'api-mcp',
    label: 'REST API & 16 MCP Tools',
    badge: '04',
    icon: Cpu,
    keywords: 'rest api mcp json-rpc tools curl auth jwt api key skills connectors playground',
  },
  {
    id: 'pwa-mobile',
    label: 'Mobile PWA & Floor UX',
    badge: '05',
    icon: Smartphone,
    keywords: 'pwa mobile iphone android offline install wcag accessibility 7-piece qc hindi gujarati tamil',
  },
  {
    id: 'deploy',
    label: 'Self-Hosting & Security',
    badge: '06',
    icon: ShieldCheck,
    keywords: 'render docker compose rbac audit prometheus security self host ci cd github',
  },
];

const MACHINE_TABLE = [
  {
    machine: 'Thies / Fong’s / Sedomat Dye Jet',
    protocol: 'OPC-UA / Modbus TCP → MQTT',
    topic: 'texrft/mill/dye/JET-01',
    signals: 'temp_c, bath_ph, pressure_bar, liquor_ratio, delta_e_pred',
    gate: 'Flags ΔE > 0.85 or pH outside 10.0–11.4',
  },
  {
    machine: 'Brückner 8-Chamber Stenter',
    protocol: 'Modbus TCP → MQTT',
    topic: 'texrft/mill/finish/STENTER-01',
    signals: 'chamber_temp_c, speed_mpm, residual_moisture_pct, gsm_live',
    gate: 'Flags overheat > 195 °C or moisture > 7.5%',
  },
  {
    machine: 'Picanol OmniPlus Air-Jet Loom',
    protocol: 'OPC-UA → MQTT',
    topic: 'texrft/mill/weave/LOOM-14',
    signals: 'rpm, efficiency_pct, warp_stops_hr, weft_stops_hr',
    gate: 'Flags warp stops > 2.2/hr',
  },
  {
    machine: 'Datacolor / X-Rite Spectrophotometer',
    protocol: 'File Watcher (.qtx / .csv)',
    topic: 'POST /api/v1/dyeing/upload-spectro',
    signals: 'L*, a*, b*, ΔE CMC(2:1), D65/TL84/CWF',
    gate: 'Auto-flags metamerism & computes dye add-on',
  },
  {
    machine: '4-Point AI Vision Inspection Frame',
    protocol: 'RTSP → ONNX Edge Agent',
    topic: 'texrft/mill/qc/VISION-04',
    signals: 'pts_per_100sqyd, fabric_speed_mpm, defects_detected',
    gate: 'Auto-holds roll when > 24 pts / 100 sq yd',
  },
  {
    machine: 'Hot-Air Seam-Tape Line',
    protocol: 'MQTT / RS-485 Bridge',
    topic: 'texrft/mill/sew/SEAM-02',
    signals: 'nozzle_temp_c, roller_bar, bond_strength_n',
    gate: 'Flags bond drop < 28 N',
  },
];

interface Props {
  onNavigate: (path: string) => void;
}

export function DocsPortal({ onNavigate }: Props) {
  const [activeId, setActiveId] = useState<string>('architecture');
  const [query, setQuery] = useState('');
  const [liveResult, setLiveResult] = useState<{ label: string; status: number; body: string } | null>(null);
  const [running, setRunning] = useState(false);

  const visibleSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.filter(
      (s) => s.label.toLowerCase().includes(q) || s.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://texrft-ai-os.onrender.com';

  async function runLiveProbe(label: string, path: string, init?: RequestInit) {
    setRunning(true);
    try {
      const res = await fetch(path, init);
      const data = await res.json();
      setLiveResult({
        label,
        status: res.status,
        body: JSON.stringify(data, null, 2).slice(0, 1800),
      });
    } catch (e) {
      setLiveResult({
        label,
        status: 0,
        body: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setRunning(false);
    }
  }

  function jumpTo(id: string) {
    setActiveId(id);
    const el = document.getElementById(`doc-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section
        aria-label="Documentation header"
        className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-blue-950 to-teal-950 p-5 text-white shadow-sm sm:p-7"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-sky-200 uppercase">
              <BookOpen className="h-3.5 w-3.5" />
              TexRFT AI OS · Interactive Web &amp; Mobile PWA Docs
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Platform, Machine Telemetry &amp; Data Engineering Handbook
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              Complete production guide for connecting textile PLCs, spectrophotometers, 4-point vision
              cameras, real-time WebSocket streams, Bronze→Silver→Gold lakehouse pipelines, REST APIs,
              and 16 native MCP tools — 100% open-source and self-hostable.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/telemetry')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <Radio className="h-4 w-4" />
              Open Live PLC Stream
            </button>
            <a
              href="/api/v1/telemetry/export.ndjson"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Download className="h-4 w-4" />
              Download NDJSON
            </a>
          </div>
        </div>

        {/* Instant Search */}
        <div className="mt-5 max-w-xl">
          <label htmlFor="docs-search" className="sr-only">
            Search documentation topics
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="docs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PLC protocols, MQTT, dbt SQL, MCP tools, PWA install..."
              className="min-h-[44px] w-full rounded-xl border border-white/20 bg-white/10 py-2.5 pr-4 pl-10 text-sm text-white placeholder-slate-300 backdrop-blur-xs focus:border-sky-400 focus:bg-slate-900/80"
            />
          </div>
        </div>
      </section>

      {/* Mobile Horizontal Pill Nav (Sticky below header) */}
      <nav
        aria-label="Documentation sections"
        className="no-scrollbar sticky top-14 z-10 flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 shadow-xs backdrop-blur-md lg:hidden"
      >
        {visibleSections.map((s) => {
          const Icon = s.icon;
          const active = activeId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => jumpTo(s.id)}
              aria-current={active ? 'location' : undefined}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {s.label}
            </button>
          );
        })}
      </nav>

      {/* Main 2-Column Layout: Sticky Desktop TOC + Rich Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        {/* Desktop Sticky TOC */}
        <aside className="hidden lg:block">
          <nav
            aria-label="Documentation table of contents"
            className="sticky top-20 space-y-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
          >
            <div className="px-2.5 py-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              On This Page
            </div>
            {visibleSections.map((s) => {
              const Icon = s.icon;
              const active = activeId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => jumpTo(s.id)}
                  aria-current={active ? 'location' : undefined}
                  className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                    active
                      ? 'bg-blue-50 text-blue-800 ring-1 ring-blue-200'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono text-[10px] text-slate-400">{s.badge}</span>
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Documentation Article */}
        <article className="min-w-0 max-w-full space-y-8 overflow-x-hidden">
          {/* 01 Architecture */}
          {visibleSections.some((s) => s.id === 'architecture') && (
            <section
              id="doc-architecture"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <Layers className="h-4 w-4" />
                01 · System Architecture &amp; Zero Lock-In Stack
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Independent FastAPI + React PWA Built for Textile Mill Floors
              </h2>
              <p className="text-sm leading-relaxed text-slate-700">
                TexRFT AI OS runs as a completely self-contained open-source platform with zero vendor
                lock-in. The Python FastAPI backend serves REST endpoints, real-time WebSocket machine
                telemetry, native MCP JSON-RPC 2.0 tools, and the code-split React 19 PWA frontend from
                a single container or autoscaling Render cluster.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { k: 'Frontend PWA', v: 'React 19 · Vite 6 · Tailwind v4', d: 'Offline SW + Mobile Bottom Nav' },
                  { k: 'Backend Core', v: 'Python 3.12 · FastAPI · WS', d: 'JWT + bcrypt 5-role RBAC' },
                  { k: 'Data Layer', v: 'SQLite / TimescaleDB · dbt', d: 'Bronze → Silver → Gold KPIs' },
                  { k: 'AI & Agents', v: '16 MCP Tools · 6 RFT Skills', d: 'Ollama / vLLM / OpenAI-compat' },
                ].map((c) => (
                  <div key={c.k} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="text-[11px] font-bold text-blue-700 uppercase">{c.k}</div>
                    <div className="mt-1 text-xs font-bold text-slate-900">{c.v}</div>
                    <div className="mt-0.5 text-[11px] text-slate-600">{c.d}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 02 Real-Time Machine PLC */}
          {visibleSections.some((s) => s.id === 'machines') && (
            <section
              id="doc-machines"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <Radio className="h-4 w-4" />
                02 · Real-Time Machine Connectivity (PLC / OPC-UA / Modbus / MQTT)
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Connect Live Dye Jets, Stenters, Looms, Spectros &amp; Vision Frames
              </h2>
              <p className="text-sm leading-relaxed text-slate-700">
                Every machine publishes normalized JSON telemetry over MQTT (or directly via HTTPS POST)
                into <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">/api/v1/telemetry/ingest</code>.
                The server evaluates real-time textile RFT thresholds, persists events, dispatches
                WhatsApp/Telegram/Webhook alerts on anomalies, and broadcasts live frames over{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">WS /ws/telemetry</code>.
              </p>

              {/* Responsive Card-Table for Mobile + Desktop */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                    <tr>
                      <th className="px-3.5 py-2.5">Machine / Sensor</th>
                      <th className="px-3.5 py-2.5">Protocol</th>
                      <th className="px-3.5 py-2.5">MQTT Topic / Endpoint</th>
                      <th className="px-3.5 py-2.5">Real-Time Anomaly Gate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {MACHINE_TABLE.map((row) => (
                      <tr key={row.machine} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-slate-900">{row.machine}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.protocol}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-blue-700">{row.topic}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.gate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <CodeBlock
                title="Run the Standalone Mill MQTT Stream Worker"
                lang="bash"
                code={`# 1. Install paho-mqtt on your mill edge PC / Raspberry Pi / IPC
pip install paho-mqtt requests

# 2. Point the worker at your factory MQTT broker & TexRFT server
export MQTT_BROKER_HOST="192.168.10.50"
export MQTT_TOPIC="texrft/mill/+/+"
export TEXRFT_API_URL="${baseUrl}"
export TEXRFT_API_KEY="texrft_live_demo_rft_key_2026"

python3 data_engineering/mqtt_stream_worker.py`}
              />
            </section>
          )}

          {/* 03 Data Engineering */}
          {visibleSections.some((s) => s.id === 'data-eng') && (
            <section
              id="doc-data-eng"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <Database className="h-4 w-4" />
                03 · Bronze → Silver → Gold Data Engineering &amp; Lakehouse
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Production Time-Series &amp; ML Feature Pipeline
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <div className="text-xs font-bold text-amber-800">BRONZE · Raw Machine Stream</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    Append-only PLC, spectrophotometer, and ONNX vision frames stored in{' '}
                    <code className="font-mono">machine_telemetry</code> (TimescaleDB hypertable in
                    PostgreSQL production).
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                  <div className="text-xs font-bold text-blue-800">SILVER · Validated &amp; Enriched</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    Real-time schema validation, unit normalization, lot-to-carton genealogy joins, and
                    rolling anomaly flags (<code className="font-mono">anomaly_flag</code>).
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <div className="text-xs font-bold text-emerald-800">GOLD · Shift RFT &amp; ML Features</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    15-minute shift KPIs built by{' '}
                    <code className="font-mono">data_engineering/dbt_models/gold_rft_shift_kpis.sql</code>{' '}
                    plus instant NDJSON export for DuckDB, Iceberg, Snowflake, or BigQuery.
                  </p>
                </div>
              </div>

              <CodeBlock
                title="Query Live Lakehouse NDJSON Directly in DuckDB"
                lang="sql"
                code={`-- Zero-ETL analytics directly over the live TexRFT NDJSON stream
INSTALL httpfs; LOAD httpfs;
SELECT
  machine_id,
  COUNT(*) AS events,
  SUM(anomaly_flag) AS anomalies,
  ROUND(100.0 * (1 - AVG(anomaly_flag)), 2) AS machine_rft_pct
FROM read_ndjson_auto('${baseUrl}/api/v1/telemetry/export.ndjson')
GROUP BY machine_id
ORDER BY anomalies DESC;`}
              />
            </section>
          )}

          {/* 04 REST API & MCP */}
          {visibleSections.some((s) => s.id === 'api-mcp') && (
            <section
              id="doc-api-mcp"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <Cpu className="h-4 w-4" />
                04 · REST API, 16 Native MCP Tools &amp; Live Try-It Playground
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Test Live Endpoints Right From This Page
              </h2>
              <p className="text-sm leading-relaxed text-slate-700">
                Authenticate with JWT cookies/Bearer tokens for human operators, or scoped{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">X-API-Key</code>{' '}
                headers for edge scripts and external AI agents calling{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">POST /mcp</code>.
              </p>

              {/* Interactive Live Try-It Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => runLiveProbe('GET /health', '/health')}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  Test GET /health
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() =>
                    runLiveProbe('GET /api/v1/telemetry/snapshot', '/api/v1/telemetry/snapshot')
                  }
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                  Test Live Machine Snapshot
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() =>
                    runLiveProbe('POST /mcp (tools/list — 16 tools)', '/mcp', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'X-API-Key': 'texrft_live_demo_rft_key_2026',
                      },
                      body: JSON.stringify({
                        jsonrpc: '2.0',
                        id: 1,
                        method: 'tools/list',
                        params: {},
                      }),
                    })
                  }
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  Test MCP tools/list (16)
                </button>
              </div>

              {liveResult && (
                <div className="overflow-hidden rounded-xl border border-emerald-300 bg-slate-950 text-slate-100">
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3.5 py-2 text-xs">
                    <span className="font-semibold text-emerald-400">{liveResult.label}</span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                      HTTP {liveResult.status}
                    </span>
                  </div>
                  <pre className="max-h-72 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed">
                    {liveResult.body}
                  </pre>
                </div>
              )}

              <CodeBlock
                title="Call Native MCP Tool: get_live_machine_telemetry"
                lang="bash"
                code={`curl -X POST "${baseUrl}/mcp" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: texrft_live_demo_rft_key_2026" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 42,
    "method": "tools/call",
    "params": {
      "name": "get_live_machine_telemetry",
      "arguments": {}
    }
  }'`}
              />
            </section>
          )}

          {/* 05 Mobile PWA & Floor UX */}
          {visibleSections.some((s) => s.id === 'pwa-mobile') && (
            <section
              id="doc-pwa-mobile"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <Smartphone className="h-4 w-4" />
                05 · Mobile PWA Install, Offline Floor Queue &amp; WCAG Accessibility
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Built for Supervisors Walking the Dye-House &amp; Sewing Floor
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs font-bold text-slate-900">Install on iPhone / iPad (Safari)</div>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-slate-700">
                    <li>Open <span className="font-mono text-blue-700">{baseUrl}</span> in Safari.</li>
                    <li>Tap the <strong>Share</strong> icon in the bottom bar.</li>
                    <li>Tap <strong>Add to Home Screen</strong> → launches full-screen like a native app.</li>
                  </ol>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs font-bold text-slate-900">Install on Android / Desktop Chrome</div>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-slate-700">
                    <li>Open the app in Chrome or Edge.</li>
                    <li>Tap <strong>Install App</strong> in the address bar or browser menu.</li>
                    <li>App shell caches automatically via <span className="font-mono">/sw.js</span> + offline 7-piece QC queue.</li>
                  </ol>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                <strong>Accessibility (WCAG 2.1 AA):</strong> Every interactive control uses high-contrast
                typography, visible keyboard focus rings, semantic ARIA landmarks, minimum 44px mobile touch
                targets in the bottom navigation bar, and multilingual floor QC labels (EN / HI / GU / TA).
              </p>
            </section>
          )}

          {/* 06 Self-Hosting & Security */}
          {visibleSections.some((s) => s.id === 'deploy') && (
            <section
              id="doc-deploy"
              className="scroll-mt-28 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase">
                <ShieldCheck className="h-4 w-4" />
                06 · Self-Hosting (Render / Docker) &amp; Security Governance
              </div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                Deploy Anywhere in Under 3 Minutes
              </h2>
              <CodeBlock
                title="Self-Host Full Stack with TimescaleDB + Redis + Ollama"
                lang="bash"
                code={`git clone https://github.com/HarishBoke/texrft-ai-os.git
cd texrft-ai-os
docker compose -f docker-compose.prod.yml up -d --build`}
              />
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <a
                  href="https://github.com/HarishBoke/texrft-ai-os"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-100"
                >
                  GitHub Repository
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href="/docs"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/api-mcp');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 font-semibold text-blue-800 hover:bg-blue-100"
                >
                  Open REST API &amp; MCP Console
                </a>
                <a
                  href="/metrics"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Prometheus /metrics
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
}
