import { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  Bell,
  Cable,
  Database,
  Send,
  Play,
  CheckCircle2,
  Server,
  Download,
  Terminal,
} from 'lucide-react';
import { api } from '../api/client';

interface Props {
  onRequireAuth: () => void;
}

export function IntegrationsOps({ onRequireAuth }: Props) {
  const [llm, setLlm] = useState({
    provider: 'deterministic',
    base_url: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    timeout_sec: 12,
  });
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [connectors, setConnectors] = useState<Array<Record<string, string>>>([]);
  const [edgeAgents, setEdgeAgents] = useState<Array<Record<string, string>>>([]);
  const [skills, setSkills] = useState<Array<Record<string, unknown>>>([]);
  const [catalog, setCatalog] = useState<Array<Record<string, string>>>([]);
  const [skillResult, setSkillResult] = useState<string>('');
  const [erpOutput, setErpOutput] = useState<string>('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'skills' | 'llm' | 'all'>('skills');

  const [newCh, setNewCh] = useState({
    name: 'Dye-House Webhook',
    channel_type: 'webhook',
    target: 'https://n8n.local/webhook/texrft',
    min_severity: 'warning',
  });

  const load = useCallback(async () => {
    try {
      const [l, a, e, s, c] = await Promise.all([
        api.getLlmConfig(),
        api.getAlertChannels(),
        api.getErpConnectors(),
        api.getSkills(),
        api.getConnectorCatalog(),
      ]);
      setLlm({
        provider: String(l.config.provider || 'deterministic'),
        base_url: String(l.config.base_url || 'http://localhost:11434/v1'),
        model: String(l.config.model || 'qwen2.5:7b'),
        timeout_sec: Number(l.config.timeout_sec || 12),
      });
      setChannels(a.channels);
      setHistory(a.history);
      setConnectors(e.connectors);
      setEdgeAgents(e.edge_agents);
      setSkills(s.skills);
      setCatalog(c.connectors);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function handleAuthErr(ex: unknown) {
    const m = ex instanceof Error ? ex.message : String(ex);
    setErr(m);
    if (m.toLowerCase().includes('authentication required')) onRequireAuth();
  }

  async function saveLlm(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await api.saveLlmConfig(llm);
      setMsg(`Saved open-source LLM provider: ${llm.provider} (${llm.model}).`);
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function addChannel(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await api.createAlertChannel(newCh);
      setMsg(`Added ${newCh.channel_type.toUpperCase()} alert channel: ${newCh.name}`);
      await load();
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function fireTestAlert() {
    setErr(null);
    try {
      const res = await api.testAlert({
        event_type: 'DYE_DELTA_E_DRIFT',
        severity: 'critical',
        message: 'DB-4091 School Navy drifted to ΔE 1.72 — corrective dose queued.',
      });
      setMsg(`Dispatched test escalation to ${res.dispatched_count} active channel(s).`);
      await load();
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function triggerErp(connector: string) {
    setErr(null);
    try {
      const res = await api.runErpSync(connector, 'style_orders');
      setErpOutput(
        typeof res.payload === 'string'
          ? res.payload
          : JSON.stringify(res.payload, null, 2)
      );
      setMsg(`Generated ${connector} sync payload (${res.record_count} style orders).`);
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function triggerPlcSim() {
    setErr(null);
    try {
      const res = await api.simulatePlcPush({
        machine_id: 'Soft-Flow Jet J-02',
        batch_id: 'DB-4091',
        water_hardness_ppm: 36.0,
        tds_ppm: 215.0,
        bath_ph: 10.6,
        liquor_ratio: 7.5,
        steam_bar: 4.9,
        temp_peak_c: 60.4,
      });
      setMsg(`Edge PLC Push (${res.id}): ${res.gate_status} — ${res.gate_notes}`);
      await load();
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function triggerVisionSim() {
    setErr(null);
    try {
      const res = await api.simulateEdgeVision({
        camera_id: 'CAM-FRAME-01',
        roll_code: `RL-EDGE-${Math.floor(100 + Math.random() * 899)}`,
        style_code: 'SW-12',
        fabric_name: '30s Combed Fleece',
        supplier: 'Bhiwandi Knits',
        length_yd: 120,
        width_in: 60,
        gsm_target: 240,
        gsm_actual: 242,
        detections: [
          { label: 'slubs', meter: 14.2, confidence: 0.95 },
          { label: 'oil_stains', meter: 52.8, confidence: 0.92 },
        ],
      });
      setMsg(`Edge Vision Camera (${res.roll_id}): ${res.points_per_100_sqyd} pts · ${res.grade} · ${res.decision}`);
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  async function runRftSkill(skillId: string) {
    setErr(null);
    try {
      const res = await api.executeSkill(skillId, {});
      setMsg(`Skill ${skillId}: ${res.summary}`);
      setSkillResult(JSON.stringify(res, null, 2));
    } catch (ex) {
      handleAuthErr(ex);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Integrations &amp; Edge</h1>
          <p className="mt-1 text-sm text-slate-500">
            AI skills, open-source LLM, alert escalations, PLC/vision edge agents, and TallyPrime / Odoo ERP sync
          </p>
        </div>
        <PageTabs
          ariaLabel="Integrations views"
          active={tab}
          onChange={(id) => setTab(id as 'skills' | 'llm' | 'all')}
          tabs={[
            { id: 'skills', label: `AI Skills (${skills.length})` },
            { id: 'llm', label: 'LLM, Alerts & ERP' },
            { id: 'all', label: 'Show All' },
          ]}
        />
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

      {/* Step 3: Plug-and-Play Mill IT Edge Installer & Day-1 Handover Kit */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Terminal className="h-4 w-4 text-slate-700" />
            Mill IT Edge Installer &amp; Day-1 Go-Live Kit
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Pre-configured scripts for factory Windows PCs (Datacolor .QTX + TallyPrime) and Linux/Pi PLC gateways.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/onboarding/edge-installer.ps1"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Windows PC (.ps1)
          </a>
          <a
            href="/api/v1/onboarding/edge-installer.sh"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            Linux / Pi (.sh)
          </a>
          <a
            href="/api/v1/onboarding/handover-checklist.md"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 text-xs font-semibold text-blue-800 transition hover:bg-blue-100"
          >
            <Download className="h-3.5 w-3.5" />
            Day-1 Handover Checklist (.md)
          </a>
        </div>
      </div>

      {/* Row 0: Plug-and-Play RFT AI Skills & Connector Catalog */}
      {(tab === 'skills' || tab === 'all') && (
      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs text-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900">
              Plug-and-Play Textile RFT AI Skills ({skills.length}) &amp; Connector Catalog ({catalog.length})
            </div>
            <p className="text-slate-500">
              Callable from UI, REST (<code className="font-mono">/api/v1/skills</code>), or native MCP (<code className="font-mono">execute_rft_skill</code>).
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((sk) => (
            <div key={String(sk.id)} className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 transition hover:border-slate-300">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {String(sk.category)}
                  </span>
                </div>
                <div className="mt-1.5 font-semibold text-slate-900">{String(sk.name)}</div>
                <div className="mt-1 text-[11px] text-slate-600">{String(sk.description)}</div>
              </div>
              <button
                type="button"
                onClick={() => runRftSkill(String(sk.id))}
                className="mt-3 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <Play className="h-3 w-3 text-slate-500" />
                Run skill
              </button>
            </div>
          ))}
        </div>
        {skillResult && (
          <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-blue-200">
            {skillResult}
          </pre>
        )}
      </div>
      )}

      {/* Row 1: Pluggable Open-Source LLM + Production Stack */}
      {(tab === 'llm' || tab === 'all') && (
      <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={saveLlm} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Cpu className="h-4 w-4 text-blue-700" />
            Pluggable Open-Source LLM Provider (Owner Only)
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Provider Mode</span>
              <select
                value={llm.provider}
                onChange={(e) => setLlm({ ...llm, provider: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                <option value="deterministic">Deterministic Physics/SQL Engine (Zero External)</option>
                <option value="ollama">Ollama On-Prem (Llama 3 / Qwen 2.5)</option>
                <option value="vllm">vLLM GPU Cluster (OpenAI-Compat)</option>
                <option value="openai_compat">Custom OpenAI-Compatible Endpoint</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Model ID</span>
              <input
                value={llm.model}
                onChange={(e) => setLlm({ ...llm, model: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-semibold text-slate-600">Base URL (OpenAI-Compatible /v1)</span>
            <input
              value={llm.base_url}
              onChange={(e) => setLlm({ ...llm, base_url: e.target.value })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
          >
            Save LLM Provider Config
          </button>
        </form>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Server className="h-4 w-4 text-teal-700" />
            Self-Hosted Open-Source Production Blueprint
          </div>
          <p className="text-slate-600">
            Ready to deploy on any factory server or cloud VM with zero vendor lock-in via{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">docker-compose.prod.yml</code>:
          </p>
          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-slate-200">PostgreSQL 16 + TimescaleDB</div>
            <div className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-slate-200">Redis 7 + Dedicated Worker</div>
            <div className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-slate-200">Eclipse Mosquitto MQTT</div>
            <div className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-slate-200">Ollama + Prometheus/Grafana</div>
          </div>
          <a
            href="/metrics"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Inspect Live Prometheus /metrics
          </a>
        </div>
      </div>

      {/* Row 2: Alerting Channels & History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Bell className="h-4 w-4 text-amber-600" />
              Real-Time Alert Channels (WhatsApp / Telegram / SMTP / Webhook)
            </div>
            <button
              onClick={fireTestAlert}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              <Send className="h-3.5 w-3.5" />
              Fire Test Escalation
            </button>
          </div>
          <div className="space-y-1.5">
            {channels.map((c) => (
              <div key={String(c.id)} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5">
                <div>
                  <div className="font-semibold text-slate-900">{String(c.name)}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {String(c.channel_type).toUpperCase()} · {String(c.target)}
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-700">
                  ≥ {String(c.min_severity)}
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={addChannel} className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-4">
            <input
              value={newCh.name}
              onChange={(e) => setNewCh({ ...newCh, name: e.target.value })}
              placeholder="Channel name"
              className="rounded border border-slate-200 bg-white px-2 py-1.5"
            />
            <select
              value={newCh.channel_type}
              onChange={(e) => setNewCh({ ...newCh, channel_type: e.target.value })}
              className="rounded border border-slate-200 bg-white px-2 py-1.5"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="telegram">Telegram</option>
              <option value="smtp">SMTP</option>
              <option value="webhook">Webhook</option>
            </select>
            <input
              value={newCh.target}
              onChange={(e) => setNewCh({ ...newCh, target: e.target.value })}
              placeholder="Target phone / URL"
              className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
            >
              + Add
            </button>
          </form>
        </div>

        {/* Row 2B: Edge Hardware Agents */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Cable className="h-4 w-4 text-blue-700" />
            Plug-and-Play Edge Hardware Agents (Spectro / PLC / Vision)
          </div>
          <div className="space-y-2">
            {edgeAgents.map((a) => (
              <div key={a.script} className="rounded-lg border border-slate-200 p-2.5">
                <div className="font-semibold text-slate-900">{a.name}</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {a.script} → POST {a.endpoint}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={triggerPlcSim}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
            >
              <Play className="h-3.5 w-3.5" />
              Simulate PLC Telemetry Push
            </button>
            <button
              onClick={triggerVisionSim}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Play className="h-3.5 w-3.5" />
              Simulate ONNX Vision Camera Push
            </button>
          </div>
          {history.length > 0 && (
            <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
              <div className="font-semibold text-slate-800">Latest Alert Dispatch</div>
              <div className="mt-0.5">{String(history[0].channel_name)}: {String(history[0].message)}</div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: ERP Connectors (TallyPrime XML / Odoo JSON) */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Database className="h-4 w-4 text-emerald-700" />
          Pluggable ERP Sync Connectors (TallyPrime XML · Odoo JSON · Zoho · SAP)
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {connectors.map((c) => (
            <div key={c.id} className="flex flex-col justify-between rounded-lg border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-900">{c.name}</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">{c.protocol}</div>
              </div>
              <button
                onClick={() => triggerErp(c.id)}
                className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
              >
                Generate Live Sync Payload
              </button>
            </div>
          ))}
        </div>
        {erpOutput && (
          <pre className="max-h-60 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
            {erpOutput}
          </pre>
        )}
      </div>
      </div>
      )}
    </div>
  );
}
import { PageTabs } from '../components/PageTabs';
