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

const TOKEN_KEY = 'texrft_jwt_token';
const USER_KEY = 'texrft_user';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions?: string[];
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      const txt = await res.text();
      if (txt) msg = txt;
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth & Governance
  login: (email: string, password: string) =>
    request<{ access_token: string; token_type: string; user: AuthUser }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getUsers: () =>
    request<{
      users: Array<{ id: string; email: string; name: string; role: string; active: number; created_at: string }>;
      role_matrix: Record<string, string[]>;
    }>('/api/v1/auth/users'),

  createUser: (payload: { email: string; name: string; role: string; password: string }) =>
    request<{ ok: boolean; id: string }>('/api/v1/auth/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getApiKeys: () =>
    request<{
      api_keys: Array<{
        id: string;
        name: string;
        key_prefix: string;
        scopes: string[];
        created_by: string;
        revoked: number;
        created_at: string;
      }>;
    }>('/api/v1/api-keys'),

  createApiKey: (name: string, scopes: string[]) =>
    request<{ ok: boolean; id: string; raw_key: string; key_prefix: string }>('/api/v1/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name, scopes }),
    }),

  revokeApiKey: (keyId: string) =>
    request<{ ok: boolean }>(`/api/v1/api-keys/${keyId}`, { method: 'DELETE' }),

  getAuditLogs: (limit = 60) =>
    request<{
      audit_logs: Array<{
        id: number;
        actor_email: string;
        actor_name: string;
        actor_role: string;
        action: string;
        entity_type: string;
        entity_id: string;
        detail: string;
        created_at: string;
      }>;
    }>(`/api/v1/audit-logs?limit=${limit}`),

  getSchedules: () =>
    request<{
      schedules: Array<{
        id: string;
        name: string;
        agent_id: string;
        cron_label: string;
        active: boolean;
        next_run_utc: string;
        last_run_utc: string;
        last_summary: string;
      }>;
    }>('/api/v1/schedules'),

  runSchedule: (jobId: string) =>
    request<{ job_id: string; summary: string }>(`/api/v1/schedules/${jobId}/run`, {
      method: 'POST',
    }),

  // Core Textile RFT
  getOverview: () => request<OverviewResponse>('/api/v1/overview'),

  createOrder: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; id: string; style_code: string }>('/api/v1/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideApproval: (id: string, decision: 'approved' | 'rejected') =>
    request<{ ok: boolean }>(`/api/v1/approvals/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewer: getStoredUser()?.name || 'Plant Owner' }),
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

  uploadSpectro: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; ingested_count: number; batches: DyeBatch[] }>(
      '/api/v1/dyeing/upload-spectro',
      { method: 'POST', body: fd }
    );
  },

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
      auth?: { header: string; demo_key: string };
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

  // Phase 1 Textile Floor SME
  getFloorSme: (query?: string) =>
    request<Record<string, unknown>>(
      query ? `/api/v1/floor-sme/summary?query=${encodeURIComponent(query)}` : '/api/v1/floor-sme/summary'
    ),

  quarantineLot: (lotId: string, reason: string, cascade_yarn_lot = true) =>
    request<{ status: string; affected_lots: number; yarn_lot_id: string }>(
      `/api/v1/floor-sme/genealogy/${lotId}/quarantine`,
      { method: 'POST', body: JSON.stringify({ reason, cascade_yarn_lot }) }
    ),

  createLabDip: (payload: Record<string, unknown>) =>
    request<{ lab_dip: Record<string, unknown> }>('/api/v1/floor-sme/lab-dips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideLabDip: (id: string, status: 'approved' | 'rejected') =>
    request<{ lab_dip: Record<string, unknown> }>(`/api/v1/floor-sme/lab-dips/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  createProcessCheck: (payload: Record<string, unknown>) =>
    request<{ process_log: Record<string, unknown> }>('/api/v1/floor-sme/process-checks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncMarkerRelease: (gateId: string) =>
    request<{ release_gate: Record<string, unknown> }>(
      `/api/v1/floor-sme/release-gates/${gateId}/sync-marker`,
      { method: 'POST' }
    ),

  logTrafficLight: (payload: Record<string, unknown>) =>
    request<{ audit: Record<string, unknown>; deduplicated: boolean }>(
      '/api/v1/floor-sme/traffic-light',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Phase 2 & 3: Pluggable LLM, Alerts, Edge & ERP
  getLlmConfig: () => request<{ config: Record<string, unknown> }>('/api/v1/platform/llm-config'),

  saveLlmConfig: (payload: Record<string, unknown>) =>
    request<{ config: Record<string, unknown> }>('/api/v1/platform/llm-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAlertChannels: () =>
    request<{
      channels: Array<Record<string, unknown>>;
      history: Array<Record<string, unknown>>;
    }>('/api/v1/platform/alerts/channels'),

  createAlertChannel: (payload: Record<string, unknown>) =>
    request<{ channel: Record<string, unknown> }>('/api/v1/platform/alerts/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testAlert: (payload: Record<string, unknown>) =>
    request<{ dispatched_count: number; dispatches: Array<Record<string, unknown>> }>(
      '/api/v1/platform/alerts/test',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getErpConnectors: () =>
    request<{
      connectors: Array<Record<string, string>>;
      edge_agents: Array<Record<string, string>>;
    }>('/api/v1/integrations/erp/connectors'),

  runErpSync: (connector: string, entity: 'style_orders' | 'trims_bom') =>
    request<{ ok: boolean; connector: string; record_count: number; payload: unknown }>(
      '/api/v1/integrations/erp/sync',
      { method: 'POST', body: JSON.stringify({ connector, entity }) }
    ),

  simulatePlcPush: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; id: string; gate_status: string; gate_notes: string }>(
      '/api/v1/integrations/edge/plc-telemetry',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  simulateEdgeVision: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; roll_id: string; points_per_100_sqyd: number; grade: string; decision: string }>(
      '/api/v1/integrations/edge/vision-frame',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // AI Skills & Connector Catalog
  getSkills: () =>
    request<{ skills: Array<Record<string, unknown>>; count: number }>('/api/v1/skills'),

  executeSkill: (skillId: string, params: Record<string, unknown> = {}) =>
    request<{
      skill_id: string;
      summary: string;
      findings: Record<string, unknown>;
      recommended_actions: string[];
    }>(`/api/v1/skills/${skillId}/execute`, {
      method: 'POST',
      body: JSON.stringify({ params }),
    }),

  getConnectorCatalog: () =>
    request<{ connectors: Array<Record<string, string>>; count: number }>(
      '/api/v1/connectors/catalog'
    ),

  // Real-Time Machine Telemetry & Data Engineering
  getTelemetrySnapshot: () =>
    request<{
      machines: Array<Record<string, unknown>>;
      pipeline: Record<string, unknown>;
      recent_persisted: Array<Record<string, unknown>>;
    }>('/api/v1/telemetry/snapshot'),

  ingestTelemetry: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; frame: Record<string, unknown> }>('/api/v1/telemetry/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Multi-Tenant SaaS Auth & Credit Billing
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    account_type: 'individual' | 'organization';
    organization_name?: string;
  }) =>
    request<{
      access_token: string;
      user: AuthUser;
      organization: Record<string, unknown>;
    }>('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  refreshToken: () =>
    request<{ access_token: string; user: AuthUser }>('/api/v1/auth/refresh', { method: 'POST' }),

  getBillingSummary: () =>
    request<{
      authenticated: boolean;
      organization: Record<string, unknown> | null;
      plans: Array<Record<string, unknown>>;
      gateways: { stripe_configured: boolean; cashfree_configured: boolean; sandbox_enabled: boolean };
      ledger: Array<Record<string, unknown>>;
    }>('/api/v1/billing/summary'),

  checkoutBilling: (payload: { plan_id: string; provider: string; extra_credits?: number }) =>
    request<{
      ok: boolean;
      provider: string;
      reference_id: string;
      checkout_url: string | null;
      organization: Record<string, unknown>;
    }>('/api/v1/billing/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  consumeCredit: (credits = 1, reason = 'AI RFT Skill execution') =>
    request<{ ok: boolean; credits_remaining: number; org_id: string }>('/api/v1/billing/consume-credit', {
      method: 'POST',
      body: JSON.stringify({ credits, reason }),
    }),

  // Step 1: Production Mode, Security Hardening, Team Invites & Password Reset
  getSystemConfig: () =>
    request<{
      demo_mode: boolean;
      mcp_demo_key_enabled: boolean;
      email_provider: string;
      plant: { name: string; location: string; shift: string };
    }>('/api/v1/system/config'),

  updateSystemSecurity: (payload: {
    demo_mode?: boolean;
    mcp_demo_key_enabled?: boolean;
    plant_name?: string;
    plant_location?: string;
    plant_shift?: string;
  }) =>
    request<{ status: string; config: Record<string, unknown> }>('/api/v1/system/security', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listInvites: () =>
    request<{ invites: Array<Record<string, string>> }>('/api/v1/auth/invites'),

  inviteTeamMember: (payload: { email: string; name: string; role: string }) =>
    request<{
      status: string;
      email: string;
      role: string;
      invite_url: string;
      invite_token: string;
      email_delivery: Record<string, unknown>;
    }>('/api/v1/auth/invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acceptInvite: (payload: { token: string; password: string; name?: string }) =>
    request<{ access_token: string; user: AuthUser }>('/api/v1/auth/accept-invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    request<{ status: string; message: string; email_provider?: string; dev_reset_token?: string }>(
      '/api/v1/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) }
    ),

  resetPassword: (token: string, new_password: string) =>
    request<{ status: string; message: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),

  // Step 2: Mill Master Data Onboarding & CSV Bulk Import
  importMasterCsv: async (
    entity: 'style_orders' | 'raw_materials' | 'floor_lines',
    file: File,
    replaceExisting = false
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('replace_existing', String(replaceExisting));
    const token = getStoredToken();
    const res = await fetch(`/api/v1/onboarding/import/${entity}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text);
        detail = parsed.detail || text;
      } catch {
        /* ignore */
      }
      throw new Error(detail || `HTTP ${res.status}`);
    }
    return JSON.parse(text) as {
      status: string;
      entity: string;
      imported: number;
      skipped: number;
      errors: string[];
    };
  },

  resetDemoData: (confirmation: string) =>
    request<{ status: string; message: string; cleared: Record<string, number> }>(
      '/api/v1/onboarding/reset-demo-data',
      { method: 'POST', body: JSON.stringify({ confirmation }) }
    ),

  // Step 4: Terms, Privacy & India DPDP Act 2023 Data Rights
  getLegalDocuments: () =>
    request<{
      effective_date: string;
      jurisdiction: string;
      plant_name: string;
      grievance_officer_email: string;
      retention_schedule: Array<{ category: string; retention: string; legal_basis: string }>;
      sub_processors: Array<{ name: string; purpose: string; region: string }>;
    }>('/api/v1/legal/documents'),

  submitDpdpRequest: (request_type: 'export' | 'correction' | 'erasure' | 'grievance', details = '') =>
    request<{
      status: string;
      ticket_id: string;
      request_type: string;
      message: string;
      exported_data: Record<string, unknown> | null;
    }>('/api/v1/legal/data-request', {
      method: 'POST',
      body: JSON.stringify({ request_type, details }),
    }),
};

export function formatInr(amount: number): string {
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} L`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}
