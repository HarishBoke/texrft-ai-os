from __future__ import annotations

import json
import sqlite3
from typing import Any

from backend.db import rows_to_dicts
from backend.models import ShadePredictionRequest
from backend.rft_engine import (
    compute_4point_score,
    compute_aql_pass_probability,
    compute_overview_kpis,
    predict_shade_correction,
    run_named_agent,
)

MCP_PROTOCOL_VERSION = "2025-03-26"
SERVER_INFO = {
    "name": "texrft-ai-mcp",
    "version": "1.0.0",
    "title": "TexRFT AI — Textile & Garment Right-First-Time MCP Server",
}

MCP_TOOLS: list[dict[str, Any]] = [
    {
        "name": "get_plant_rft_overview",
        "description": "Get live Plant Right-First-Time (RFT) KPIs, dye-house RFT %, 4-point vision pass %, line efficiency, DHU %, rework cost saved (INR), and water saved (KL).",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "predict_dye_shade_correction",
        "description": "Compute CIELAB Delta E (CIE76 & CMC 2:1) and Kubelka-Munk corrective dye/chemical dosing recommendations to prevent bulk re-dyeing.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "substrate": {"type": "string", "default": "Cotton 100% 30s Combed"},
                "dye_class": {"type": "string", "default": "Reactive"},
                "target_l": {"type": "number"},
                "target_a": {"type": "number"},
                "target_b": {"type": "number"},
                "actual_l": {"type": "number"},
                "actual_a": {"type": "number"},
                "actual_b": {"type": "number"},
                "bath_ph": {"type": "number", "default": 10.2},
                "bath_temp_c": {"type": "number", "default": 62.0},
                "liquor_ratio": {"type": "number", "default": 8.0},
                "batch_weight_kg": {"type": "number", "default": 450.0},
            },
            "required": ["target_l", "target_a", "target_b", "actual_l", "actual_a", "actual_b"],
        },
    },
    {
        "name": "list_dye_batches",
        "description": "List dye-house batches with CIELAB Delta E, bath pH, temperature, liquor ratio, and RFT status.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "only_drifted": {
                    "type": "boolean",
                    "description": "If true, return only batches needing corrective dosing or re-dye review.",
                    "default": False,
                }
            },
        },
    },
    {
        "name": "inspect_fabric_roll_4point",
        "description": "Evaluate a fabric roll using the ASTM D5430 4-Point Vision AI grading system and return points per 100 sq.yd and release/quarantine decision.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "length_yd": {"type": "number"},
                "width_in": {"type": "number"},
                "holes": {"type": "integer", "default": 0},
                "slubs": {"type": "integer", "default": 0},
                "oil_stains": {"type": "integer", "default": 0},
                "barre": {"type": "integer", "default": 0},
                "shade_drift": {"type": "integer", "default": 0},
            },
            "required": ["length_yd", "width_in"],
        },
    },
    {
        "name": "get_floor_dhu_and_pareto",
        "description": "Return shop-floor line efficiency vs target, inline DHU %, and top defect Pareto root causes.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "check_tna_and_material_cover",
        "description": "Check overdue TNA style milestones and fabric/yarn/trims days of cover against supplier lead times.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "predict_style_aql_readiness",
        "description": "Predict AQL 2.5 final buyer inspection pass probability for a specific style code (e.g., RP-14, RS-22, KC-08, SW-12).",
        "inputSchema": {
            "type": "object",
            "properties": {"style_code": {"type": "string"}},
            "required": ["style_code"],
        },
    },
    {
        "name": "run_rft_ai_agent",
        "description": "Execute one of the 6 named TexRFT AI agents (agent-shade, agent-vision, agent-dhu, agent-tna, agent-costing, agent-aql) and log findings to Factory Pulse.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "agent_id": {
                    "type": "string",
                    "enum": [
                        "agent-shade",
                        "agent-vision",
                        "agent-dhu",
                        "agent-tna",
                        "agent-costing",
                        "agent-aql",
                    ],
                }
            },
            "required": ["agent_id"],
        },
    },
    {
        "name": "trace_lot_genealogy",
        "description": "Trace upstream/downstream textile lot genealogy across Yarn Lot -> Greige Roll -> Dye Batch -> Fabric Roll -> Cut Lot -> Style -> Carton.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Any yarn lot, dye batch, roll code, cut lot, or style code (e.g. YL-26-4401 or DB-4091)"}
            },
            "required": ["query"],
        },
    },
    {
        "name": "evaluate_cut_release_gate",
        "description": "Evaluate Center-Selvedge-Center (C-S-C) shade banding, wash shrinkage %, and GSM variance to determine if a fabric roll can be released to cutting.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "delta_e_left_center": {"type": "number"},
                "delta_e_right_center": {"type": "number"},
                "warp_shrinkage_pct": {"type": "number"},
                "weft_shrinkage_pct": {"type": "number"},
                "gsm_target": {"type": "number"},
                "gsm_actual": {"type": "number"},
                "marker_synced": {"type": "boolean"},
            },
            "required": ["delta_e_left_center", "delta_e_right_center", "warp_shrinkage_pct", "weft_shrinkage_pct", "gsm_target", "gsm_actual"],
        },
    },
    {
        "name": "log_traffic_light_audit",
        "description": "Log a 7-piece inline roving QC audit on a sewing line and classify GREEN (0 defects), YELLOW (1 defect), or RED (2+ defects).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "line_id": {"type": "string"},
                "operator_name": {"type": "string"},
                "operation_name": {"type": "string"},
                "style_code": {"type": "string"},
                "defects_found": {"type": "integer"},
                "defect_notes": {"type": "string"},
            },
            "required": ["line_id", "operator_name", "operation_name", "style_code", "defects_found"],
        },
    },
    {
        "name": "list_rft_skills",
        "description": "List all plug-and-play Textile RFT AI Skills available for automated execution.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "execute_rft_skill",
        "description": "Execute a named Textile RFT AI Skill (skill-shade-remedy, skill-yarn-quarantine, skill-cut-gate-audit, skill-tls-red-response, skill-aql-dispatch-pack, skill-erp-po-sync).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "skill_id": {"type": "string"},
                "query": {"type": "string"},
            },
            "required": ["skill_id"],
        },
    },
    {
        "name": "list_connector_catalog",
        "description": "List all plug-and-play mill hardware, ERP, AI, alerting, and observability connectors.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "get_live_machine_telemetry",
        "description": "Return real-time OPC-UA/Modbus/MQTT telemetry frames across dye jets, stenter, air-jet looms, 4-point vision camera, and seam-tape lines with anomaly flags.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "get_data_pipeline_health",
        "description": "Return Bronze -> Silver -> Gold real-time data engineering pipeline throughput, active WebSocket subscribers, persisted telemetry count, and anomaly totals.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
]

MCP_RESOURCES: list[dict[str, Any]] = [
    {
        "uri": "texrft://plant/overview",
        "name": "Plant RFT Overview",
        "description": "Live plant-wide Right-First-Time metrics, rework savings, and water savings.",
        "mimeType": "application/json",
    },
    {
        "uri": "texrft://dyeing/batches",
        "name": "Dye-House Batches",
        "description": "Active and recent dye batches with CIELAB coordinates, Delta E, and bath telemetry.",
        "mimeType": "application/json",
    },
    {
        "uri": "texrft://floor/defect-pareto",
        "name": "Defect Pareto & Root Causes",
        "description": "Ranked shop-floor defects with AI-identified machine calibration root causes.",
        "mimeType": "application/json",
    },
    {
        "uri": "texrft://tna/style-orders",
        "name": "Style Orders & TNA Milestones",
        "description": "All active style orders with 9-milestone TNA status, cutting-to-packing progress, and AQL readiness.",
        "mimeType": "application/json",
    },
]

MCP_PROMPTS: list[dict[str, Any]] = [
    {
        "name": "rft_shift_handover_brief",
        "description": "Generate an executive shift-handover RFT briefing for the plant manager and master dyer.",
        "arguments": [],
    },
    {
        "name": "dye_batch_redye_prevention",
        "description": "Analyze a drifted dye batch and draft a master-dyer sign-off note for corrective dosing.",
        "arguments": [{"name": "batch_id", "description": "Dye batch ID (e.g., DB-4091)", "required": True}],
    },
    {
        "name": "aql_pre_inspection_audit",
        "description": "Audit a style order's dye, fabric, and inline DHU telemetry before booking buyer AQL 2.5 inspection.",
        "arguments": [{"name": "style_code", "description": "Style code (e.g., RS-22)", "required": True}],
    },
]


def _tool_result(payload: Any, is_error: bool = False) -> dict[str, Any]:
    return {
        "content": [{"type": "text", "text": json.dumps(payload, indent=2)}],
        "structuredContent": payload if isinstance(payload, dict) else {"result": payload},
        "isError": is_error,
    }


def handle_mcp_jsonrpc(req: dict[str, Any], conn: sqlite3.Connection) -> dict[str, Any]:
    req_id = req.get("id")
    method = req.get("method", "")
    params = req.get("params") or {}

    def ok(result: Any) -> dict[str, Any]:
        return {"jsonrpc": "2.0", "id": req_id, "result": result}

    def err(code: int, message: str) -> dict[str, Any]:
        return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}

    if method == "initialize":
        return ok(
            {
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "serverInfo": SERVER_INFO,
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {"subscribe": False, "listChanged": False},
                    "prompts": {"listChanged": False},
                },
            }
        )

    if method in ("notifications/initialized", "ping"):
        return ok({})

    if method == "tools/list":
        return ok({"tools": MCP_TOOLS})

    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        try:
            if name == "get_plant_rft_overview":
                return ok(_tool_result(compute_overview_kpis(conn)))

            if name == "predict_dye_shade_correction":
                pred = predict_shade_correction(ShadePredictionRequest(**args))
                return ok(_tool_result(pred.model_dump()))

            if name == "list_dye_batches":
                if args.get("only_drifted"):
                    rows = conn.execute("SELECT * FROM dye_batches WHERE rft_status != 'PASS'").fetchall()
                else:
                    rows = conn.execute("SELECT * FROM dye_batches").fetchall()
                return ok(_tool_result({"batches": rows_to_dicts(rows)}))

            if name == "inspect_fabric_roll_4point":
                defects = {
                    k: int(args.get(k, 0))
                    for k in ("holes", "slubs", "oil_stains", "barre", "shade_drift")
                }
                pts, grade, decision = compute_4point_score(
                    float(args["length_yd"]), float(args["width_in"]), defects
                )
                return ok(
                    _tool_result(
                        {
                            "points_per_100_sqyd": pts,
                            "grade": grade,
                            "recommended_decision": decision,
                            "pass_threshold": 24.0,
                            "defects": defects,
                        }
                    )
                )

            if name == "get_floor_dhu_and_pareto":
                lines = rows_to_dicts(conn.execute("SELECT * FROM floor_lines").fetchall())
                pareto = rows_to_dicts(
                    conn.execute("SELECT * FROM defect_pareto ORDER BY count DESC").fetchall()
                )
                return ok(_tool_result({"lines": lines, "defect_pareto": pareto}))

            if name == "check_tna_and_material_cover":
                overdue = rows_to_dicts(
                    conn.execute("SELECT style_code, style_name, buyer, next_milestone, milestone_delay_days, slack_days FROM style_orders WHERE milestone_delay_days > 0").fetchall()
                )
                shortages = rows_to_dicts(
                    conn.execute("SELECT * FROM raw_materials WHERE days_of_cover < lead_time_days").fetchall()
                )
                return ok(_tool_result({"overdue_styles": overdue, "material_shortages": shortages}))

            if name == "predict_style_aql_readiness":
                sc = str(args.get("style_code", "")).upper()
                row = conn.execute("SELECT * FROM style_orders WHERE UPPER(style_code)=?", (sc,)).fetchone()
                if not row:
                    return ok(_tool_result({"error": f"Style '{sc}' not found"}, is_error=True))
                o = dict(row)
                prob = compute_aql_pass_probability(o["dye_rft_score"], o["fabric_4pt_score"], o["inline_dhu"])
                return ok(
                    _tool_result(
                        {
                            "style_code": o["style_code"],
                            "style_name": o["style_name"],
                            "buyer": o["buyer"],
                            "aql_pass_probability_pct": prob,
                            "aql_status": o["aql_status"],
                            "ready_to_book": prob >= 92.0,
                            "inputs": {
                                "dye_rft_score": o["dye_rft_score"],
                                "fabric_4pt_score": o["fabric_4pt_score"],
                                "inline_dhu_pct": o["inline_dhu"],
                            },
                        }
                    )
                )

            if name == "run_rft_ai_agent":
                res = run_named_agent(str(args["agent_id"]), conn)
                return ok(_tool_result(res))

            if name == "trace_lot_genealogy":
                q = f"%{str(args.get('query', '')).strip()}%"
                lots = rows_to_dicts(
                    conn.execute(
                        """
                        SELECT * FROM lot_genealogy
                        WHERE yarn_lot_id LIKE ? OR greige_roll_id LIKE ? OR dye_batch_id LIKE ?
                           OR fabric_roll_id LIKE ? OR cut_lot_id LIKE ? OR style_code LIKE ? OR carton_batch LIKE ?
                        """,
                        (q, q, q, q, q, q, q),
                    ).fetchall()
                )
                return ok(_tool_result({"query": args.get("query"), "matched_lots": len(lots), "genealogy": lots}))

            if name == "evaluate_cut_release_gate":
                from backend.floor_sme import evaluate_cut_release
                band, status = evaluate_cut_release(
                    float(args["delta_e_left_center"]),
                    float(args["delta_e_right_center"]),
                    float(args["warp_shrinkage_pct"]),
                    float(args["weft_shrinkage_pct"]),
                    float(args["gsm_target"]),
                    float(args["gsm_actual"]),
                    bool(args.get("marker_synced", False)),
                )
                return ok(_tool_result({"shade_band": band, "cut_release_status": status, "can_cut": status == "released"}))

            if name == "log_traffic_light_audit":
                import uuid
                from backend.db import _now_iso
                from backend.floor_sme import classify_traffic_light
                defects = int(args["defects_found"])
                light, action_req = classify_traffic_light(defects)
                aid = f"TLS-{uuid.uuid4().hex[:5].upper()}"
                conn.execute(
                    "INSERT INTO traffic_light_audits VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        aid, str(args["line_id"]), str(args["operator_name"]), str(args["operation_name"]),
                        str(args["style_code"]), 7, defects, str(args.get("defect_notes", "")),
                        light, action_req, "MCP Agent", None, _now_iso(),
                    ),
                )
                conn.commit()
                return ok(_tool_result({"audit_id": aid, "light": light, "action_required": action_req}))

            if name == "list_rft_skills":
                from backend.skills_registry import RFT_SKILLS
                return ok(_tool_result({"skills": RFT_SKILLS, "count": len(RFT_SKILLS)}))

            if name == "execute_rft_skill":
                from backend.skills_registry import execute_skill_logic
                res = execute_skill_logic(str(args["skill_id"]), {"query": args.get("query")}, conn)
                return ok(_tool_result(res))

            if name == "list_connector_catalog":
                from backend.skills_registry import CONNECTOR_CATALOG
                return ok(_tool_result({"connectors": CONNECTOR_CATALOG, "count": len(CONNECTOR_CATALOG)}))

            if name == "get_live_machine_telemetry":
                from backend.telemetry_stream import get_telemetry_snapshot
                return ok(_tool_result(get_telemetry_snapshot()))

            if name == "get_data_pipeline_health":
                from backend.telemetry_stream import get_telemetry_snapshot
                snap = get_telemetry_snapshot()
                return ok(_tool_result(snap["pipeline"]))

            return err(-32601, f"Unknown MCP tool: {name}")
        except Exception as exc:
            return ok(_tool_result({"error": str(exc)}, is_error=True))

    if method == "resources/list":
        return ok({"resources": MCP_RESOURCES})

    if method == "resources/read":
        uri = params.get("uri", "")
        if uri == "texrft://plant/overview":
            data = compute_overview_kpis(conn)
        elif uri == "texrft://dyeing/batches":
            data = rows_to_dicts(conn.execute("SELECT * FROM dye_batches").fetchall())
        elif uri == "texrft://floor/defect-pareto":
            data = rows_to_dicts(conn.execute("SELECT * FROM defect_pareto ORDER BY count DESC").fetchall())
        elif uri == "texrft://tna/style-orders":
            data = rows_to_dicts(conn.execute("SELECT * FROM style_orders").fetchall())
        else:
            return err(-32602, f"Unknown resource URI: {uri}")
        return ok(
            {
                "contents": [
                    {"uri": uri, "mimeType": "application/json", "text": json.dumps(data, indent=2)}
                ]
            }
        )

    if method == "prompts/list":
        return ok({"prompts": MCP_PROMPTS})

    if method == "prompts/get":
        pname = params.get("name", "")
        pargs = params.get("arguments") or {}
        if pname == "rft_shift_handover_brief":
            kpis = compute_overview_kpis(conn)
            msg = f"Create a concise shift handover brief for Surat Textile Plant. Current KPIs: {json.dumps(kpis)}"
        elif pname == "dye_batch_redye_prevention":
            bid = pargs.get("batch_id", "DB-4091")
            msg = f"Inspect dye batch {bid} using list_dye_batches and predict_dye_shade_correction, then draft a master-dyer sign-off note."
        elif pname == "aql_pre_inspection_audit":
            sc = pargs.get("style_code", "RS-22")
            msg = f"Run predict_style_aql_readiness for style {sc} and list the exact defects to clear before booking buyer AQL 2.5 inspection."
        else:
            return err(-32602, f"Unknown prompt: {pname}")
        return ok(
            {
                "description": pname,
                "messages": [{"role": "user", "content": {"type": "text", "text": msg}}],
            }
        )

    return err(-32601, f"Unsupported MCP method: {method}")
