import type {
  AiAgent,
  DefectPareto,
  DyeBatch,
  FabricRoll,
  FloorLine,
  OverviewResponse,
  RawMaterial,
  ShadePrediction,
  StyleOrder,
  TrimBomItem,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`HTTP ${res.status}: ${txt}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getOverview: () => request<OverviewResponse>('/api/v1/overview'),

  decideApproval: (id: string, decision: 'approved' | 'rejected') =>
    request<{ ok: boolean }>(`/api/v1/approvals/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewer: 'Jignesh Patel' }),
    }),

  getDyeBatches: () =>
    request<{
      summary: {
        total_batches: number;
        rft_pass_count: number;
        dye_rft_pct: number;
        avg_delta_e: number;
        water_saved_liters: number;
        cost_saved_inr: number;
      };
      batches: DyeBatch[];
      rft_journey: Array<{ phase: string; rft: number }>;
    }>('/api/v1/dyeing/batches'),

  predictShade: (payload: Record<string, unknown>) =>
    request<ShadePrediction>('/api/v1/dyeing/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyDyeCorrection: (batchId: string) =>
    request<{ ok: boolean; batch: DyeBatch }>(`/api/v1/dyeing/batches/${batchId}/apply-correction`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getVisionRolls: () =>
    request<{
      summary: {
        total_rolls: number;
        released_count: number;
        blocked_count: number;
        pass_rate_pct: number;
        avg_points: number;
      };
      rolls: FabricRoll[];
    }>('/api/v1/vision/rolls'),

  scanRoll: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; roll: FabricRoll }>('/api/v1/vision/scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideRoll: (rollId: string, decision: 'Released' | 'Quarantined', reason?: string) =>
    request<{ ok: boolean }>(`/api/v1/vision/rolls/${rollId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    }),

  getFloor: () =>
    request<{
      summary: {
        avg_efficiency_pct: number;
        pieces_today: number;
        avg_dhu_pct: number;
        total_wip: number;
      };
      lines: FloorLine[];
      defect_pareto: DefectPareto[];
      wip_by_stage: Array<{ stage: string; pieces: number }>;
      dhu_trend: Array<{ day: string; dhu: number; target: number }>;
    }>('/api/v1/floor'),

  rebalanceLine: (lineId: string) =>
    request<{ ok: boolean; line: FloorLine }>(`/api/v1/floor/lines/${lineId}/rebalance`, {
      method: 'POST',
    }),

  logDefect: (line_id: string, defect_type: string, count: number) =>
    request<{ ok: boolean }>('/api/v1/floor/defects', {
      method: 'POST',
      body: JSON.stringify({ line_id, defect_type, count }),
    }),

  getTna: () =>
    request<{ style_orders: StyleOrder[]; raw_materials: RawMaterial[] }>('/api/v1/tna'),

  updateMilestone: (orderId: string, action: 'complete_next' | 'replan') =>
    request<{ ok: boolean }>(`/api/v1/tna/${orderId}/milestone`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  getDispatch: () =>
    request<{
      style_orders: StyleOrder[];
      trims_bom: TrimBomItem[];
      weekly_packed: Array<{ week: string; packed: number; plan: number }>;
    }>('/api/v1/dispatch'),

  dispatchAction: (
    orderId: string,
    action: 'advance_stage' | 'book_inspection' | 'pass_inspection' | 'generate_eway'
  ) =>
    request<{ ok: boolean }>(`/api/v1/dispatch/${orderId}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  getAgents: () =>
    request<{ agents: AiAgent[]; guardrails: string[] }>('/api/v1/ai/agents'),

  runAgent: (agentId: string) =>
    request<{
      agent_id: string;
      agent_name: string;
      summary: string;
      findings: string[];
      ran_at: string;
    }>(`/api/v1/ai/agents/${agentId}/run`, { method: 'POST' }),

  askCopilot: (question: string) =>
    request<{
      answer: string;
      tools_used: string[];
      metrics_snapshot: Record<string, number>;
      source: string;
    }>('/api/v1/copilot/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  getMcpInfo: () =>
    request<{
      protocolVersion: string;
      serverInfo: { name: string; version: string; title: string };
      transports: { streamable_http: string; stdio_command: string };
      tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
      resources: Array<{ uri: string; name: string; description: string; mimeType: string }>;
      prompts: Array<{ name: string; description: string; arguments: Array<Record<string, unknown>> }>;
    }>('/mcp/info'),

  callMcpRpc: (method: string, params?: Record<string, unknown>) =>
    request<Record<string, unknown>>('/mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params: params || {} }),
    }),
};

export function formatInr(amount: number): string {
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} L`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}
