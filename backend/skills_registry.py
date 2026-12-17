from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from backend.auth import require_roles
from backend.db import get_conn, log_pulse, record_audit, rows_to_dicts
from backend.rft_engine import compute_aql_pass_probability, compute_overview_kpis

router = APIRouter(prefix="/api/v1", tags=["AI Skills & Connector Registry"])

RFT_SKILLS: list[dict[str, Any]] = [
    {
        "id": "skill-shade-remedy",
        "name": "Lab-to-Bulk Shade Drift & Water Root-Cause Remedy",
        "category": "Dye-House RFT",
        "trigger": "On ΔE > 0.85 or Water Hardness > 50 ppm",
        "inputs": ["batch_id (optional)"],
        "description": "Correlates CIELAB ΔE drift with pre-dyeing water hardness/pH telemetry and produces an auditable Kubelka-Munk corrective dosing plan.",
    },
    {
        "id": "skill-yarn-quarantine",
        "name": "Upstream Yarn-Lot Blast-Radius Analyzer",
        "category": "Traceability",
        "trigger": "On Roll Quarantine or Shrinkage Failure",
        "inputs": ["query (yarn lot or dye batch)"],
        "description": "Traces every greige roll, dye batch, fabric roll, cut lot, and carton linked to a suspect yarn lot before defective fabric hits cutting.",
    },
    {
        "id": "skill-cut-gate-audit",
        "name": "Pre-Cutting C-S-C Shade Banding & Shrinkage Audit",
        "category": "Cutting & Fabric QC",
        "trigger": "Before Spreading / Marker Release",
        "inputs": [],
        "description": "Audits all fabric rolls for Center-Selvedge-Center ΔE (> 0.50) and unsynced warp/weft shrinkage allowances to block panel-shade mismatch.",
    },
    {
        "id": "skill-tls-red-response",
        "name": "RED 7-Piece Traffic-Light Stop-Line Recovery SOP",
        "category": "Shop Floor QC",
        "trigger": "On RED 7-Piece Roving Audit",
        "inputs": [],
        "description": "Identifies all RED/YELLOW inline roving audits, pinpoints machine/operator root causes, and generates a 30-piece containment checklist.",
    },
    {
        "id": "skill-aql-dispatch-pack",
        "name": "Buyer AQL 2.5 Pre-Inspection Readiness Audit",
        "category": "Dispatch & AQL",
        "trigger": "48h Before Ex-Factory",
        "inputs": [],
        "description": "Scores every open style order's AQL 2.5 pass probability across Dye RFT, 4-Point Roll Grade, and Inline DHU; flags orders needing rework before booking.",
    },
    {
        "id": "skill-erp-po-sync",
        "name": "Trims BOM Shortage → TallyPrime / Odoo PO Draft",
        "category": "ERP & Supply Chain",
        "trigger": "Daily 8:30 AM TNA Scan",
        "inputs": [],
        "description": "Detects raw material & trim cover gaps below supplier lead time and prepares ready-to-import ERP purchase order drafts.",
    },
]

CONNECTOR_CATALOG: list[dict[str, Any]] = [
    {"id": "datacolor-qtx", "name": "Datacolor Match Textile (.qtx / Watcher)", "category": "Spectrophotometer", "protocol": "File / HTTP Multipart", "mode": "plug-and-play", "endpoint": "/api/v1/dyeing/upload-spectro"},
    {"id": "xrite-csv", "name": "X-Rite Color iMatch (.csv / Watcher)", "category": "Spectrophotometer", "protocol": "File / HTTP Multipart", "mode": "plug-and-play", "endpoint": "/api/v1/dyeing/upload-spectro"},
    {"id": "plc-mqtt", "name": "Thies / Fong's / Sclavos Dye-Jet PLC", "category": "Industrial IoT", "protocol": "MQTT / OPC-UA Bridge", "mode": "plug-and-play", "endpoint": "/api/v1/integrations/edge/plc-telemetry"},
    {"id": "vision-onnx", "name": "4-Point Inspection Frame Camera (ONNX/YOLO)", "category": "Computer Vision", "protocol": "RTSP Edge -> REST", "mode": "plug-and-play", "endpoint": "/api/v1/integrations/edge/vision-frame"},
    {"id": "tallyprime-xml", "name": "TallyPrime Accounting & Inventory", "category": "ERP", "protocol": "XML Envelope (Port 9000)", "mode": "ready", "endpoint": "/api/v1/integrations/erp/sync"},
    {"id": "odoo-rpc", "name": "Odoo Manufacturing & Purchase", "category": "ERP", "protocol": "JSON-RPC 2.0", "mode": "ready", "endpoint": "/api/v1/integrations/erp/sync"},
    {"id": "ollama-vllm", "name": "Ollama / vLLM On-Prem Open-Source LLM", "category": "AI Intelligence", "protocol": "OpenAI-Compatible /v1", "mode": "pluggable", "endpoint": "/api/v1/platform/llm-config"},
    {"id": "mcp-jsonrpc", "name": "Model Context Protocol (MCP) Server", "category": "AI Agents", "protocol": "JSON-RPC 2.0 + stdio", "mode": "native", "endpoint": "/mcp"},
    {"id": "whatsapp-telegram", "name": "WhatsApp / Telegram / SMTP / n8n Alerts", "category": "Alerting", "protocol": "Webhook / Cloud API", "mode": "pluggable", "endpoint": "/api/v1/platform/alerts/channels"},
    {"id": "prometheus-grafana", "name": "Prometheus & Grafana Observability", "category": "Monitoring", "protocol": "OpenMetrics /metrics", "mode": "native", "endpoint": "/metrics"},
]


class ExecuteSkillRequest(BaseModel):
    params: dict[str, Any] = {}


def execute_skill_logic(skill_id: str, params: dict[str, Any], conn) -> dict[str, Any]:
    skill = next((s for s in RFT_SKILLS if s["id"] == skill_id), None)
    if not skill:
        raise KeyError(f"Unknown skill '{skill_id}'")

    if skill_id == "skill-shade-remedy":
        drifted = rows_to_dicts(conn.execute("SELECT id, style_code, shade_name, delta_e, bath_ph, liquor_ratio FROM dye_batches WHERE delta_e > 0.85 ORDER BY delta_e DESC").fetchall())
        blocked_water = rows_to_dicts(conn.execute("SELECT batch_id, water_hardness_ppm, bath_ph, gate_status, gate_notes FROM dye_process_logs WHERE gate_status != 'PASS'").fetchall())
        return {
            "skill_id": skill_id,
            "summary": f"Found {len(drifted)} drifted dye batch(es) and {len(blocked_water)} water/pH gate warning(s).",
            "findings": {"drifted_batches": drifted, "water_gate_alerts": blocked_water},
            "recommended_actions": [
                "Verify water softener regeneration before dosing next reactive batch (target < 50 ppm CaCO3).",
                "Apply Kubelka-Munk corrective dose on drifted lots before unloading soft-flow jets.",
            ],
        }

    if skill_id == "skill-yarn-quarantine":
        q = str(params.get("query") or "YL-26-4401")
        like = f"%{q}%"
        lots = rows_to_dicts(
            conn.execute(
                "SELECT * FROM lot_genealogy WHERE yarn_lot_id LIKE ? OR dye_batch_id LIKE ? OR style_code LIKE ?",
                (like, like, like),
            ).fetchall()
        )
        return {
            "skill_id": skill_id,
            "summary": f"Blast-radius trace for '{q}' matched {len(lots)} linked lot(s).",
            "findings": {"query": q, "linked_lots": lots},
            "recommended_actions": [
                "Hold all active rolls sharing the suspect yarn lot before cutting table spreading.",
                "Issue vendor debit note if 4-point defects > 24 pts/100 sq.yd.",
            ],
        }

    if skill_id == "skill-cut-gate-audit":
        blocked = rows_to_dicts(conn.execute("SELECT * FROM fabric_release_gates WHERE cut_release_status != 'released'").fetchall())
        return {
            "skill_id": skill_id,
            "summary": f"{len(blocked)} fabric roll(s) currently blocked from cutting (C-S-C shade or shrinkage).",
            "findings": {"blocked_rolls": blocked},
            "recommended_actions": [
                "Segregate rolls with C-S-C ΔE > 0.50 out of bulk lay plans.",
                "Sync warp/weft wash-shrinkage allowances into CAD markers before releasing blocked_shrinkage rolls.",
            ],
        }

    if skill_id == "skill-tls-red-response":
        alerts = rows_to_dicts(conn.execute("SELECT * FROM traffic_light_audits WHERE light IN ('RED','YELLOW') ORDER BY id DESC").fetchall())
        return {
            "skill_id": skill_id,
            "summary": f"{sum(1 for a in alerts if a['light']=='RED')} RED stop-line and {sum(1 for a in alerts if a['light']=='YELLOW')} YELLOW coaching audits active.",
            "findings": {"active_tls_alerts": alerts},
            "recommended_actions": [
                "Stop RED operations immediately, recalibrate seam-tape roller pressure/tension, and 100% inspect last 30 garments.",
                "Re-audit YELLOW operators in 60 minutes.",
            ],
        }

    if skill_id == "skill-aql-dispatch-pack":
        orders = rows_to_dicts(conn.execute("SELECT style_code, style_name, buyer, dye_rft_score, fabric_4pt_score, inline_dhu, aql_status FROM style_orders").fetchall())
        scored = []
        for o in orders:
            prob = compute_aql_pass_probability(o["dye_rft_score"], o["fabric_4pt_score"], o["inline_dhu"])
            scored.append({**o, "predicted_aql_pass_pct": prob, "ready_to_book": prob >= 92.0})
        return {
            "skill_id": skill_id,
            "summary": f"{sum(1 for s in scored if s['ready_to_book'])}/{len(scored)} style orders ready for AQL 2.5 booking (>= 92% pass probability).",
            "findings": {"styles": scored},
            "recommended_actions": [
                "Hold buyer AQL booking for any style below 92% until inline DHU drops under 2.5%.",
            ],
        }

    # skill-erp-po-sync
    shortages = rows_to_dicts(conn.execute("SELECT * FROM raw_materials WHERE days_of_cover < lead_time_days").fetchall())
    kpis = compute_overview_kpis(conn)
    return {
        "skill_id": skill_id,
        "summary": f"{len(shortages)} raw material/trim item(s) below supplier lead-time cover; ready for TallyPrime/Odoo PO sync.",
        "findings": {"shortages": shortages, "plant_rft_pct": kpis["plant_rft_pct"]},
        "recommended_actions": [
            "Export TallyPrime XML or Odoo JSON-RPC purchase orders from /integrations to prevent rush-rework delays.",
        ],
    }


@router.get("/skills")
def list_skills() -> dict[str, Any]:
    return {"skills": RFT_SKILLS, "count": len(RFT_SKILLS)}


@router.post("/skills/{skill_id}/execute")
def execute_skill(
    skill_id: str,
    body: ExecuteSkillRequest,
    user: dict = Depends(require_roles("owner", "master_dyer", "qc_lead", "floor_supervisor", "merchandiser")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        try:
            result = execute_skill_logic(skill_id, body.params, conn)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        log_pulse(conn, f"RFT Skill [{skill_id}]: {result['summary']}", actor=user["name"], severity="info")
        record_audit(conn, user, "EXECUTE_RFT_SKILL", "rft_skill", skill_id, result["summary"])
        conn.commit()
        return result
    finally:
        conn.close()


@router.get("/connectors/catalog")
def get_connector_catalog() -> dict[str, Any]:
    return {"connectors": CONNECTOR_CATALOG, "count": len(CONNECTOR_CATALOG)}
