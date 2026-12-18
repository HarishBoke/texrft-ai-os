import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Radio,
  Pause,
  Play,
  AlertTriangle,
  Download,
  Zap,
  Database,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api } from '../api/client';
import { PageTabs } from '../components/PageTabs';

interface MachineFrame {
  machine_id: string;
  machine_name: string;
  machine_type: string;
  protocol: string;
  style_code: string;
  batch_id: string;
  metrics: Record<string, number>;
  anomaly: boolean;
  anomaly_reason: string;
  timestamp: string;
}

interface TrendPoint {
  time: string;
  jet1Temp: number;
  jet1Ph: number;
  jet1DeltaE: number;
}

interface Props {
  onRequireAuth: () => void;
}

export function LiveTelemetry({ onRequireAuth }: Props) {
  const [machines, setMachines] = useState<MachineFrame[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [wsState, setWsState] = useState<'connecting' | 'live' | 'paused' | 'offline'>('connecting');
  const [tab, setTab] = useState<'machines' | 'curve' | 'all'>('machines');
  const [streamedTotal, setStreamedTotal] = useState(0);
  const [anomaliesTotal, setAnomaliesTotal] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pausedRef = useRef(false);

  const ingestFrames = useCallback((frames: MachineFrame[], streamed?: number, anomalies?: number) => {
    setMachines(frames);
    if (typeof streamed === 'number') setStreamedTotal(streamed);
    if (typeof anomalies === 'number') setAnomaliesTotal(anomalies);
    const jet1 = frames.find((f) => f.machine_id === 'JET-01');
    if (jet1) {
      setTrend((prev) => [
        ...prev.slice(-19),
        {
          time: jet1.timestamp.replace(' UTC', ''),
          jet1Temp: Number(jet1.metrics.temp_c ?? 60),
          jet1Ph: Number(jet1.metrics.bath_ph ?? 10.6),
          jet1DeltaE: Number(jet1.metrics.delta_e_pred ?? 0.62),
        },
      ]);
    }
  }, []);

  useEffect(() => {
    api.getTelemetrySnapshot().then((snap) => {
      ingestFrames(
        snap.machines as unknown as MachineFrame[],
        Number(snap.pipeline.bronze_events_streamed ?? 0),
        Number(snap.pipeline.anomalies_detected ?? 0)
      );
    });

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/telemetry`);
    ws.onopen = () => setWsState('live');
    ws.onmessage = (ev) => {
      if (pausedRef.current) return;
      try {
        const data = JSON.parse(ev.data);
        if (Array.isArray(data.machines)) {
          ingestFrames(data.machines, data.streamed_total, data.anomalies_total);
        }
      } catch {
        // ignore malformed frame
      }
    };
    ws.onerror = () => setWsState('offline');
    ws.onclose = () => setWsState((prev) => (prev === 'paused' ? 'paused' : 'offline'));
    return () => ws.close();
  }, [ingestFrames]);

  function togglePause() {
    pausedRef.current = !pausedRef.current;
    setWsState(pausedRef.current ? 'paused' : 'live');
  }

  async function injectAnomaly() {
    setErr(null);
    try {
      const res = await api.ingestTelemetry({
        machine_id: 'JET-01',
        machine_name: 'Thies Soft-Flow Dye Jet 1',
        machine_type: 'Dyeing Jet',
        protocol: 'OPC-UA -> MQTT',
        style_code: 'SW-12',
        batch_id: 'DB-4091',
        metrics: {
          temp_c: 64.2,
          bath_ph: 11.7,
          pressure_bar: 3.6,
          liquor_ratio: 8.5,
          delta_e_pred: 1.46,
        },
      });
      setMsg(
        `Injected live PLC anomaly on JET-01: ${String(res.frame.anomaly_reason)} (persisted + broadcasted over WebSocket + alert dispatched).`
      );
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      if (m.toLowerCase().includes('authentication required')) onRequireAuth();
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-blue-700 uppercase">
            <Radio className={`h-3.5 w-3.5 ${wsState === 'live' ? 'animate-pulse text-emerald-600' : 'text-slate-400'}`} />
            REAL-TIME MACHINE STREAM &amp; DATA ENGINEERING ({wsState.toUpperCase()})
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Live PLC / MQTT Telemetry, Anomaly Detection &amp; Lakehouse Pipeline
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-slate-600 sm:text-sm">
            Streaming 2-second WebSocket telemetry from Dye Jets (OPC-UA/Modbus), Stenter, Air-Jet Loom,
            4-Point Vision Frame, and Seam-Tape Line into Bronze → Silver → Gold data engineering tables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={togglePause}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {wsState === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {wsState === 'paused' ? 'Resume Stream' : 'Pause Stream'}
          </button>
          <button
            onClick={injectAnomaly}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Zap className="h-3.5 w-3.5" />
            Inject Live PLC Anomaly
          </button>
          <a
            href="/api/v1/telemetry/export.ndjson"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            <Download className="h-3.5 w-3.5" />
            NDJSON Lakehouse
          </a>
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

      {/* Bronze -> Silver -> Gold Data Engineering Pipeline Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700">
            <Layers className="h-3.5 w-3.5" />
            BRONZE · RAW MACHINE STREAM
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">{streamedTotal}</div>
          <div className="text-[11px] text-slate-500">OPC-UA / Modbus / RTSP → MQTT → WS</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            SILVER · STREAM ANOMALY GATE
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-700">{anomaliesTotal}</div>
          <div className="text-[11px] text-slate-500">Auto-flags ΔE &gt; 0.85, pH, Overheat, Bond</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <Database className="h-3.5 w-3.5" />
            GOLD · TIMESCALEDB + DBT ML FEATURES
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-slate-900">gold_rft_shift_kpis.sql</div>
          <div className="text-[11px] text-slate-500">15m continuous aggregates + NDJSON/Parquet</div>
        </div>
      </div>

      {/* Live Recharts Curve for JET-01 */}
      <PageTabs
        ariaLabel="Live telemetry views"
        active={tab}
        onChange={(id) => setTab(id as 'machines' | 'curve' | 'all')}
        tabs={[
          { id: 'machines', label: `Live Machines (${machines.length})` },
          { id: 'curve', label: 'JET-01 Telemetry Curve' },
          { id: 'all', label: 'Show All' },
        ]}
      />

      {(tab === 'curve' || tab === 'all') && (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Live Dye-Jet Telemetry Curve — JET-01 (Thies Soft-Flow · DB-4091)
            </h2>
            <p className="text-xs text-slate-500">Real-time Temperature (°C) &amp; Bath pH pushed via WebSocket</p>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
            WS /ws/telemetry
          </span>
        </div>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748B' }} />
              <YAxis yAxisId="left" domain={['auto', 'auto']} tick={{ fontSize: 10, fill: '#1D4ED8' }} />
              <YAxis yAxisId="right" orientation="right" domain={[9, 12.5]} tick={{ fontSize: 10, fill: '#0D9488' }} />
              <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 11 }} />
              <Line yAxisId="left" type="monotone" dataKey="jet1Temp" name="Temp °C" stroke="#1D4ED8" strokeWidth={2} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="jet1Ph" name="Bath pH" stroke="#0D9488" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      )}

      {/* Live 6-Machine Grid */}
      {(tab === 'machines' || tab === 'all') && (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {machines.map((m) => (
          <div
            key={m.machine_id}
            className={`rounded-xl border p-4 text-xs shadow-xs transition ${
              m.anomaly
                ? 'border-rose-300 bg-rose-50/60'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[11px] font-bold text-blue-700">
                  {m.machine_id} · {m.protocol}
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">{m.machine_name}</div>
                <div className="text-[11px] text-slate-500">
                  {m.style_code} · {m.batch_id} · {m.timestamp}
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  m.anomaly ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {m.anomaly ? 'ANOMALY' : 'NOMINAL'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              {Object.entries(m.metrics).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 px-2 py-1 ring-1 ring-slate-200/80">
                  <span className="text-slate-500">{k}: </span>
                  <span className="font-bold text-slate-900">{v}</span>
                </div>
              ))}
            </div>

            {m.anomaly && (
              <div className="mt-2.5 rounded-lg bg-rose-100 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800">
                {m.anomaly_reason}
              </div>
            )}
          </div>
        ))}
      </div>
      )}
    </div>
  );
}
