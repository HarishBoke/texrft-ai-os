export interface Milestone {
  name: string;
  status: 'done' | 'active' | 'overdue' | 'pending';
}

export interface StyleOrder {
  id: string;
  style_code: string;
  style_name: string;
  buyer: string;
  buyer_city: string;
  season: string;
  order_qty: number;
  cut_qty: number;
  stitched_qty: number;
  finished_qty: number;
  packed_qty: number;
  cartons_packed: number;
  cartons_total: number;
  pcs_per_carton: number;
  ex_factory_date: string;
  days_to_dispatch: number;
  next_milestone: string;
  milestone_delay_days: number;
  slack_days: number;
  dye_rft_score: number;
  fabric_4pt_score: number;
  inline_dhu: number;
  aql_status: string;
  lr_eway: string;
  order_value_inr: number;
  milestones: Milestone[];
  aql_pass_probability?: number;
}

export interface ApprovalItem {
  id: string;
  title: string;
  category: string;
  vendor_or_unit: string;
  detail: string;
  amount_inr: number;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface PulseEvent {
  id: number;
  message: string;
  actor: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  created_at: string;
}

export interface OverviewKpis {
  plant_rft_pct: number;
  plant_rft_target: number;
  dye_rft_pct: number;
  vision_pass_pct: number;
  line_efficiency_pct: number;
  avg_dhu_pct: number;
  rework_saved_inr: number;
  water_saved_kl: number;
  dispatches_due_week: number;
  overdue_style_count: number;
  short_material_count: number;
  pending_approvals_count: number;
  pending_approvals_inr: number;
  headline: string;
}

export interface OverviewResponse {
  plant: { name: string; location: string; shift: string };
  kpis: OverviewKpis;
  style_orders: StyleOrder[];
  approvals: ApprovalItem[];
  factory_pulse: PulseEvent[];
  season_cutoffs: Array<{ name: string; region: string; open_orders: number; days_left: number }>;
}

export interface DyeBatch {
  id: string;
  style_code: string;
  machine: string;
  substrate: string;
  dye_class: string;
  shade_name: string;
  target_hex: string;
  actual_hex: string;
  target_l: number;
  target_a: number;
  target_b: number;
  actual_l: number;
  actual_a: number;
  actual_b: number;
  delta_e: number;
  bath_ph: number;
  bath_temp_c: number;
  conductivity_ms: number;
  liquor_ratio: number;
  batch_weight_kg: number;
  rft_status: 'PASS' | 'CORRECTIVE_DOSE' | 'REDYE_RISK';
  correction_applied: number;
  updated_at: string;
}

export interface ShadePrediction {
  delta_e_76: number;
  delta_e_cmc: number;
  rft_status: 'PASS' | 'CORRECTIVE_DOSE' | 'REDYE_RISK';
  rft_pass_probability: number;
  predicted_post_correction_delta_e: number;
  water_saved_liters: number;
  cost_saved_inr: number;
  dosing_recommendations: Array<{ component: string; adjustment: string; reason: string }>;
  process_warnings: string[];
}

export interface FabricRoll {
  id: string;
  roll_code: string;
  style_code: string;
  fabric_name: string;
  supplier: string;
  length_yd: number;
  width_in: number;
  gsm_target: number;
  gsm_actual: number;
  shrinkage_pct: number;
  points_per_100_sqyd: number;
  grade: string;
  defects: Record<string, number>;
  decision: string;
  scanned_at: string;
}

export interface FloorLine {
  id: string;
  name: string;
  kind: string;
  supervisor: string;
  operators: number;
  running_style: string;
  efficiency_pct: number;
  target_pct: number;
  dhu_pct: number;
  pieces_today: number;
  status: string;
}

export interface DefectPareto {
  id: number;
  defect_type: string;
  count: number;
  stage: string;
  ai_root_cause: string;
}

export interface RawMaterial {
  id: string;
  name: string;
  category: string;
  unit: string;
  free_stock: number;
  allocated_stock: number;
  days_of_cover: number;
  lead_time_days: number;
  impacted_styles: string;
  supplier: string;
  rush_rework_risk: string;
}

export interface TrimBomItem {
  id: string;
  style_code: string;
  trim_name: string;
  per_piece_qty: number;
  wastage_pct: number;
  total_required: number;
  preferred_vendor: string;
  rate_inr: number;
  lead_time_days: number;
  lot_match_status: string;
  po_status: string;
}

export interface AiAgent {
  id: string;
  name: string;
  role: string;
  trigger_desc: string;
  capabilities: string[];
  hours_saved_range: string;
  inr_saved_range: string;
  status: string;
  last_run_at: string;
  last_summary: string;
}
