import { useEffect, useState } from 'react';
import { Terminal, Play, ExternalLink, Cpu, Database, MessageSquare } from 'lucide-react';
import { api } from '../api/client';

const SAMPLE_ARGS: Record<string, Record<string, unknown>> = {
  get_plant_rft_overview: {},
  predict_dye_shade_correction: {
    substrate: 'Poly-Cotton 65/35 Fleece',
    dye_class: 'Reactive',
    target_l: 22.4,
    target_a: 2.1,
    target_b: -18.6,
    actual_l: 24.1,
    actual_a: 2.8,
    actual_b: -17.1,
    bath_ph: 10.2,
    bath_temp_c: 62.5,
    liquor_ratio: 8.2,
    batch_weight_kg: 520,
  },
  list_dye_batches: { only_drifted: true },
  inspect_fabric_roll_4point: {
    length_yd: 120,
    width_in: 60,
    holes: 2,
    slubs: 3,
    oil_stains: 2,
    barre: 1,
    shade_drift: 1,
  },
  get_floor_dhu_and_pareto: {},
  check_tna_and_material_cover: {},
  predict_style_aql_readiness: { style_code: 'RS-22' },
  run_rft_ai_agent: { agent_id: 'agent-shade' },
  trace_lot_genealogy: { query: 'DB-4091' },
  execute_rft_skill: { skill_id: 'skill-shade-remedy' },
  list_rft_skills: {},
  list_connector_catalog: {},
};

export function ApiMcpHub() {
  const [info, setInfo] = useState<any>(null);
  const [selectedTool, setSelectedTool] = useState('predict_dye_shade_correction');
  const [argsJson, setArgsJson] = useState(
    JSON.stringify(SAMPLE_ARGS.predict_dye_shade_correction, null, 2)
  );
  const [rpcResponse, setRpcResponse] = useState<string>('');
  const [running, setRunning] = useState(false);

  useEffect(() => {
    api.getMcpInfo().then(setInfo);
  }, []);

  function pickTool(name: string) {
    setSelectedTool(name);
    setArgsJson(JSON.stringify(SAMPLE_ARGS[name] ?? {}, null, 2));
  }

  async function executeTool() {
    setRunning(true);
    try {
      const parsed = JSON.parse(argsJson || '{}');
      const res = await api.callMcpRpc('tools/call', { name: selectedTool, arguments: parsed });
      setRpcResponse(JSON.stringify(res, null, 2));
    } catch (err) {
      setRpcResponse(JSON.stringify({ error: String(err) }, null, 2));
    } finally {
      setRunning(false);
    }
  }

  async function readResource(uri: string) {
    setRunning(true);
    try {
      const res = await api.callMcpRpc('resources/read', { uri });
      setRpcResponse(JSON.stringify(res, null, 2));
    } finally {
      setRunning(false);
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        'texrft-ai': {
          transport: 'streamable-http',
          url: `${origin}/mcp`,
        },
        'texrft-ai-stdio': {
          command: 'python3',
          args: ['-m', 'backend.mcp_stdio'],
        },
      },
    },
    null,
    2
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-blue-700">
            AI-Native Developer &amp; Agent Integration
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Python FastAPI REST API &amp; Model Context Protocol (MCP) Server
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Connect Claude Desktop, Cursor, Ollama agents, or custom plant AI orchestrators directly to live dye-house,
            4-point vision, floor DHU, and AQL telemetry via JSON-RPC 2.0 (`POST /mcp`) or OpenAPI.
          </p>
        </div>
        <a
          href="/api/docs"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Open FastAPI Swagger UI <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Live MCP Tool Playground */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              MCP Tools ({info?.tools?.length ?? 8})
            </h2>
          </div>
          <div className="space-y-2">
            {(info?.tools ?? []).map((t: any) => (
              <button
                key={t.name}
                onClick={() => pickTool(t.name)}
                className={`block w-full rounded-lg border px-3 py-2.5 text-left transition ${
                  selectedTool === t.name
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-mono text-xs font-semibold text-blue-700">{t.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{t.description}</div>
              </button>
            ))}
          </div>

          <div className="mt-5 mb-2 flex items-center gap-2">
            <Database className="h-4 w-4 text-teal-700" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              MCP Resources (Click to Read)
            </h3>
          </div>
          <div className="space-y-1.5">
            {(info?.resources ?? []).map((r: any) => (
              <button
                key={r.uri}
                onClick={() => readResource(r.uri)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:bg-teal-50/50"
              >
                <span className="font-mono font-medium text-teal-800">{r.uri}</span>
                <span className="text-[11px] text-slate-400">Read →</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Live MCP JSON-RPC 2.0 Executor (`POST /mcp`)
                </h2>
              </div>
              <button
                onClick={executeTool}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                {running ? 'Executing…' : `Call ${selectedTool}`}
              </button>
            </div>

            <label className="block text-[11px] font-medium text-slate-500">
              Tool Arguments (JSON)
            </label>
            <textarea
              rows={7}
              value={argsJson}
              onChange={(e) => setArgsJson(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300 outline-none focus:border-blue-500"
            />

            <div className="mt-4 text-[11px] font-medium text-slate-500">
              Live JSON-RPC 2.0 Response
            </div>
            <pre className="mt-1 max-h-80 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
              {rpcResponse || '// Click "Call" above or click any MCP Resource to inspect live JSON-RPC output'}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-2 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Connect Claude Desktop / Cursor / Any MCP Client
              </h3>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-blue-200">
              {mcpClientConfig}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
