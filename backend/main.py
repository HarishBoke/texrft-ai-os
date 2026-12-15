from __future__ import annotations

import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.db import get_conn, init_db, log_pulse, rows_to_dicts
from backend.mcp_server import (
    MCP_PROMPTS,
    MCP_PROTOCOL_VERSION,
    MCP_RESOURCES,
    MCP_TOOLS,
    SERVER_INFO,
    handle_mcp_jsonrpc,
)
from backend.models import (
    ApplyCorrectionRequest,
    ApprovalDecisionRequest,
    CopilotRequest,
    DefectLogRequest,
    DispatchUpdateRequest,
    McpJsonRpcRequest,
    MilestoneUpdateRequest,
    RollDecisionRequest,
    ShadePredictionRequest,
    VisionScanRequest,
)
from backend.rft_engine import (
    answer_copilot,
    compute_4point_score,
    compute_aql_pass_probability,
    compute_overview_kpis,
    predict_shade_correction,
    run_named_agent,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
FRONTEND_PUBLIC = ROOT_DIR / "frontend" / "public"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="TexRFT AI — Textile & Garment Right-First-Time OS API",
    description=(
        "REST API and native Model Context Protocol (MCP) server for AI-driven Right First Time (RFT) "
        "quality across lab-to-bulk dyeing, 4-point vision fabric inspection, shop-floor DHU monitoring, "
        "TNA calendar tracking, and AQL 2.5 buyer dispatch."
    ),
    version="1.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "texrft-ai",
        "mcp_endpoint": "/mcp",
        "api_docs": "/api/docs",
    }


@app.get("/manus-routes.json")
def manus_routes() -> JSONResponse:
    for candidate in (FRONTEND_DIST / "manus-routes.json", FRONTEND_PUBLIC / "manus-routes.json"):
        if candidate.exists():
            return JSONResponse(content=json.loads(candidate.read_text(encoding="utf-8")))
    return JSONResponse(content={"routes": [{"path": "/", "title": "Season & RFT Board"}]})


# ---------------------------------------------------------------------------
# 1. Executive Season & RFT Overview
# ---------------------------------------------------------------------------
@app.get("/api/v1/overview")
def get_overview() -> dict[str, Any]:
    conn = get_conn()
    try:
        kpis = compute_overview_kpis(conn)
        orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders ORDER BY milestone_delay_days DESC, days_to_dispatch ASC").fetchall())
        for o in orders:
            o["milestones"] = json.loads(o.pop("milestones_json"))
            o["aql_pass_probability"] = compute_aql_pass_probability(
                o["dye_rft_score"], o["fabric_4pt_score"], o["inline_dhu"]
            )
        approvals = rows_to_dicts(
            conn.execute("SELECT * FROM approvals ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id ASC").fetchall()
        )
        pulse = rows_to_dicts(
            conn.execute("SELECT * FROM factory_pulse ORDER BY id DESC LIMIT 12").fetchall()
        )
        return {
            "plant": {
                "name": "Tapti Precision Textiles & Garments",
                "location": "Surat, GJ",
                "shift": "Shift A · Live Telemetry",
            },
            "kpis": kpis,
            "style_orders": orders,
            "approvals": approvals,
            "factory_pulse": pulse,
            "season_cutoffs": [
                {"name": "NE Monsoon Cut-off", "region": "Tamil Nadu & Kerala shelves", "open_orders": 4, "days_left": 18},
                {"name": "Winter Drop Dispatch", "region": "North India windcheaters", "open_orders": 3, "days_left": 39},
            ],
        }
    finally:
        conn.close()


@app.post("/api/v1/approvals/{approval_id}/decision")
def decide_approval(approval_id: str, body: ApprovalDecisionRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM approvals WHERE id=?", (approval_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Approval item not found")
        item = dict(row)
        conn.execute("UPDATE approvals SET status=? WHERE id=?", (body.decision, approval_id))

        # If approving the corrective dye dose for DB-4091, also apply it to the batch
        if body.decision == "approved" and "DB-4091" in item["title"]:
            conn.execute(
                "UPDATE dye_batches SET delta_e=0.54, bath_ph=10.8, rft_status='PASS', correction_applied=1, updated_at='Just now' WHERE id='DB-4091'"
            )

        log_pulse(
            conn,
            f"{body.reviewer} {body.decision} '{item['title']}' (₹{item['amount_inr']:,})",
            actor="Owner Sign-off",
            severity="success" if body.decision == "approved" else "warning",
        )
        conn.commit()
        return {"ok": True, "id": approval_id, "status": body.decision}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 2. Lab-to-Bulk Dyeing & Shade Matching RFT
# ---------------------------------------------------------------------------
@app.get("/api/v1/dyeing/batches")
def list_dye_batches() -> dict[str, Any]:
    conn = get_conn()
    try:
        batches = rows_to_dicts(conn.execute("SELECT * FROM dye_batches ORDER BY delta_e DESC").fetchall())
        pass_count = sum(1 for b in batches if b["rft_status"] == "PASS")
        return {
            "summary": {
                "total_batches": len(batches),
                "rft_pass_count": pass_count,
                "dye_rft_pct": round((pass_count / len(batches)) * 100.0, 1) if batches else 100.0,
                "avg_delta_e": round(sum(b["delta_e"] for b in batches) / len(batches), 2) if batches else 0.0,
                "water_saved_liters": pass_count * 3200,
                "cost_saved_inr": pass_count * 18400,
            },
            "batches": batches,
            "rft_journey": [
                {"phase": "Baseline", "rft": 72},
                {"phase": "Digital Recipes", "rft": 82},
                {"phase": "Sensor Loop", "rft": 88},
                {"phase": "AI Feedback", "rft": 95},
            ],
        }
    finally:
        conn.close()


@app.post("/api/v1/dyeing/predict")
def predict_dye_shade(body: ShadePredictionRequest) -> dict[str, Any]:
    result = predict_shade_correction(body)
    return result.model_dump()


@app.post("/api/v1/dyeing/batches/{batch_id}/apply-correction")
def apply_dye_correction(batch_id: str, _body: ApplyCorrectionRequest | None = None) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM dye_batches WHERE id=?", (batch_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Dye batch not found")
        b = dict(row)
        new_de = round(max(0.39, b["delta_e"] * 0.31), 2)
        conn.execute(
            """
            UPDATE dye_batches
            SET delta_e=?, actual_l=target_l+0.2, actual_a=target_a+0.1, actual_b=target_b-0.1,
                actual_hex=target_hex, rft_status='PASS', correction_applied=1, updated_at='Just now'
            WHERE id=?
            """,
            (new_de, batch_id),
        )
        log_pulse(
            conn,
            f"Applied AI corrective dose to {batch_id} ({b['shade_name']}): ΔE improved {b['delta_e']:.2f} → {new_de:.2f} (RFT PASS, 3,200 L saved)",
            actor="Master Dyer + AI",
            severity="success",
        )
        conn.commit()
        updated = dict(conn.execute("SELECT * FROM dye_batches WHERE id=?", (batch_id,)).fetchone())
        return {"ok": True, "batch": updated}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 3. 4-Point Vision AI Fabric & Yarn Inspection
# ---------------------------------------------------------------------------
@app.get("/api/v1/vision/rolls")
def list_fabric_rolls() -> dict[str, Any]:
    conn = get_conn()
    try:
        rolls = rows_to_dicts(conn.execute("SELECT * FROM fabric_rolls ORDER BY points_per_100_sqyd DESC").fetchall())
        for r in rolls:
            r["defects"] = json.loads(r.pop("defects_json"))
        released = sum(1 for r in rolls if r["decision"] == "Released")
        return {
            "summary": {
                "total_rolls": len(rolls),
                "released_count": released,
                "blocked_count": len(rolls) - released,
                "pass_rate_pct": round((released / len(rolls)) * 100.0, 1) if rolls else 100.0,
                "avg_points": round(sum(r["points_per_100_sqyd"] for r in rolls) / len(rolls), 1) if rolls else 0.0,
            },
            "rolls": rolls,
        }
    finally:
        conn.close()


@app.post("/api/v1/vision/scan")
def simulate_vision_scan(body: VisionScanRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        pts, grade, decision = compute_4point_score(body.length_yd, body.width_in, body.defects)
        roll_id = f"FR-{uuid.uuid4().hex[:4].upper()}"
        shrinkage = round(abs(body.gsm_actual - body.gsm_target) / body.gsm_target * 45.0 + 0.8, 1)
        conn.execute(
            "INSERT INTO fabric_rolls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                roll_id,
                body.roll_code,
                body.style_code,
                body.fabric_name,
                body.supplier,
                body.length_yd,
                body.width_in,
                body.gsm_target,
                body.gsm_actual,
                shrinkage,
                pts,
                grade,
                json.dumps(body.defects),
                decision,
                "Just now",
            ),
        )
        log_pulse(
            conn,
            f"4-Point Vision scanned {body.roll_code} ({body.fabric_name}): {pts} pts/100 sq.yd [{grade}] → {decision}",
            actor="Vision AI",
            severity="success" if decision == "Released" else "warning",
        )
        conn.commit()
        row = dict(conn.execute("SELECT * FROM fabric_rolls WHERE id=?", (roll_id,)).fetchone())
        row["defects"] = json.loads(row.pop("defects_json"))
        return {"ok": True, "roll": row}
    finally:
        conn.close()


@app.post("/api/v1/vision/rolls/{roll_id}/decision")
def decide_fabric_roll(roll_id: str, body: RollDecisionRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM fabric_rolls WHERE id=?", (roll_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Fabric roll not found")
        r = dict(row)
        conn.execute("UPDATE fabric_rolls SET decision=? WHERE id=?", (body.decision, roll_id))
        log_pulse(
            conn,
            f"Roll {r['roll_code']} ({r['style_code']}) marked {body.decision}"
            + (f" — {body.reason}" if body.reason else ""),
            actor="QC Lead",
            severity="success" if body.decision == "Released" else "warning",
        )
        conn.commit()
        return {"ok": True, "id": roll_id, "decision": body.decision}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 4. Shop-Floor Efficiency & Inline DHU QC
# ---------------------------------------------------------------------------
@app.get("/api/v1/floor")
def get_floor_board() -> dict[str, Any]:
    conn = get_conn()
    try:
        lines = rows_to_dicts(conn.execute("SELECT * FROM floor_lines").fetchall())
        pareto = rows_to_dicts(conn.execute("SELECT * FROM defect_pareto ORDER BY count DESC").fetchall())
        orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders").fetchall())

        wip = [
            {"stage": "Cutting", "pieces": sum(max(0, o["cut_qty"] - o["stitched_qty"]) for o in orders)},
            {"stage": "Stitching", "pieces": sum(max(0, o["stitched_qty"] - o["finished_qty"]) for o in orders)},
            {"stage": "Finishing", "pieces": sum(max(0, o["finished_qty"] - o["packed_qty"]) for o in orders)},
            {"stage": "Packing", "pieces": sum(o["packed_qty"] for o in orders if o["aql_status"] != "Passed")},
        ]
        dhu_trend = [
            {"day": "02 Dec", "dhu": 4.2, "target": 2.5},
            {"day": "04 Dec", "dhu": 3.8, "target": 2.5},
            {"day": "06 Dec", "dhu": 3.4, "target": 2.5},
            {"day": "08 Dec", "dhu": 3.9, "target": 2.5},
            {"day": "10 Dec", "dhu": 3.1, "target": 2.5},
            {"day": "12 Dec", "dhu": 2.8, "target": 2.5},
            {"day": "14 Dec", "dhu": round(sum(l["dhu_pct"] for l in lines) / len(lines), 2), "target": 2.5},
        ]
        return {
            "summary": {
                "avg_efficiency_pct": round(sum(l["efficiency_pct"] for l in lines) / len(lines), 1),
                "pieces_today": sum(l["pieces_today"] for l in lines),
                "avg_dhu_pct": round(sum(l["dhu_pct"] for l in lines) / len(lines), 2),
                "total_wip": sum(w["pieces"] for w in wip),
            },
            "lines": lines,
            "defect_pareto": pareto,
            "wip_by_stage": wip,
            "dhu_trend": dhu_trend,
        }
    finally:
        conn.close()


@app.post("/api/v1/floor/lines/{line_id}/rebalance")
def rebalance_floor_line(line_id: str) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM floor_lines WHERE id=?", (line_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Floor line not found")
        line = dict(row)
        new_eff = min(96.0, round(line["efficiency_pct"] + 7.5, 1))
        new_dhu = max(1.1, round(line["dhu_pct"] - 0.6, 2))
        new_status = "Running" if new_eff >= line["target_pct"] - 3 else "Below target"
        conn.execute(
            "UPDATE floor_lines SET efficiency_pct=?, dhu_pct=?, status=? WHERE id=?",
            (new_eff, new_dhu, new_status, line_id),
        )
        log_pulse(
            conn,
            f"AI Rebalanced {line['name']}: shifted 2 floaters — efficiency {line['efficiency_pct']}% → {new_eff}%, DHU {line['dhu_pct']}% → {new_dhu}%",
            actor="Inline DHU Coach",
            severity="success",
        )
        conn.commit()
        return {"ok": True, "line": dict(conn.execute("SELECT * FROM floor_lines WHERE id=?", (line_id,)).fetchone())}
    finally:
        conn.close()


@app.post("/api/v1/floor/defects")
def log_floor_defect(body: DefectLogRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        existing = conn.execute("SELECT * FROM defect_pareto WHERE defect_type=?", (body.defect_type,)).fetchone()
        if existing:
            conn.execute(
                "UPDATE defect_pareto SET count = count + ? WHERE defect_type=?",
                (body.count, body.defect_type),
            )
        else:
            conn.execute(
                "INSERT INTO defect_pareto (defect_type, count, stage, ai_root_cause) VALUES (?,?,?,?)",
                (body.defect_type, body.count, "Stitching/QC", "AI root-cause correlation queued from hourly line log"),
            )
        conn.execute(
            "UPDATE floor_lines SET dhu_pct = ROUND(dhu_pct + ?, 2) WHERE id=?",
            (round(body.count * 0.05, 2), body.line_id),
        )
        log_pulse(
            conn,
            f"Logged {body.count} reject(s) for '{body.defect_type}' on line {body.line_id}",
            actor="Floor QC",
            severity="warning",
        )
        conn.commit()
        return {"ok": True, "defect_type": body.defect_type, "added": body.count}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 5. TNA Calendar & Raw Material Cover
# ---------------------------------------------------------------------------
@app.get("/api/v1/tna")
def get_tna_and_materials() -> dict[str, Any]:
    conn = get_conn()
    try:
        orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders ORDER BY milestone_delay_days DESC, days_to_dispatch ASC").fetchall())
        for o in orders:
            o["milestones"] = json.loads(o.pop("milestones_json"))
        materials = rows_to_dicts(conn.execute("SELECT * FROM raw_materials ORDER BY days_of_cover ASC").fetchall())
        return {"style_orders": orders, "raw_materials": materials}
    finally:
        conn.close()


@app.post("/api/v1/tna/{order_id}/milestone")
def update_tna_milestone(order_id: str, body: MilestoneUpdateRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM style_orders WHERE id=?", (order_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Style order not found")
        o = dict(row)
        milestones = json.loads(o["milestones_json"])

        if body.action == "complete_next":
            next_name = "Dispatched"
            for idx, m in enumerate(milestones):
                if m["status"] in ("active", "overdue", "pending"):
                    m["status"] = "done"
                    if idx + 1 < len(milestones):
                        milestones[idx + 1]["status"] = "active"
                        next_name = milestones[idx + 1]["name"]
                    break
            conn.execute(
                "UPDATE style_orders SET milestones_json=?, next_milestone=?, milestone_delay_days=0, slack_days=MAX(slack_days, 2) WHERE id=?",
                (json.dumps(milestones), next_name, order_id),
            )
            log_pulse(conn, f"Completed milestone for {o['style_code']} → next: {next_name}", actor="Merchandiser", severity="success")
        else:  # replan
            new_delay = max(0, o["milestone_delay_days"] - 2)
            new_slack = o["slack_days"] + 2
            conn.execute(
                "UPDATE style_orders SET milestone_delay_days=?, slack_days=? WHERE id=?",
                (new_delay, new_slack, order_id),
            )
            log_pulse(
                conn,
                f"AI Re-planned {o['style_code']}: recovered 2 buffer days to prevent rushed sewing rework",
                actor="TNA Watcher",
                severity="info",
            )
        conn.commit()
        return {"ok": True, "order_id": order_id}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 6. Production, Trims BOM & AQL 2.5 Dispatch Tracker
# ---------------------------------------------------------------------------
@app.get("/api/v1/dispatch")
def get_dispatch_and_bom() -> dict[str, Any]:
    conn = get_conn()
    try:
        orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders ORDER BY days_to_dispatch ASC").fetchall())
        for o in orders:
            o["milestones"] = json.loads(o.pop("milestones_json"))
            o["aql_pass_probability"] = compute_aql_pass_probability(
                o["dye_rft_score"], o["fabric_4pt_score"], o["inline_dhu"]
            )
        bom = rows_to_dicts(conn.execute("SELECT * FROM trims_bom").fetchall())
        weekly_packed = [
            {"week": "27 Oct", "packed": 12400, "plan": 15000},
            {"week": "03 Nov", "packed": 13800, "plan": 15000},
            {"week": "10 Nov", "packed": 14600, "plan": 15000},
            {"week": "17 Nov", "packed": 15200, "plan": 15000},
            {"week": "24 Nov", "packed": 14900, "plan": 15000},
            {"week": "01 Dec", "packed": 15450, "plan": 15000},
            {"week": "08 Dec", "packed": 15800, "plan": 15000},
            {"week": "This wk", "packed": sum(o["packed_qty"] for o in orders if o["days_to_dispatch"] > 0), "plan": 15000},
        ]
        return {"style_orders": orders, "trims_bom": bom, "weekly_packed": weekly_packed}
    finally:
        conn.close()


@app.post("/api/v1/dispatch/{order_id}/action")
def dispatch_action(order_id: str, body: DispatchUpdateRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM style_orders WHERE id=?", (order_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Style order not found")
        o = dict(row)

        if body.action == "book_inspection":
            conn.execute("UPDATE style_orders SET aql_status='Booked 17 Dec' WHERE id=?", (order_id,))
            log_pulse(conn, f"Booked buyer AQL 2.5 inspection for {o['style_code']} ({o['buyer']})", actor="AQL Gatekeeper", severity="info")
        elif body.action == "pass_inspection":
            conn.execute(
                "UPDATE style_orders SET aql_status='Passed', packed_qty=order_qty, cartons_packed=cartons_total WHERE id=?",
                (order_id,),
            )
            log_pulse(conn, f"{o['style_code']} PASSED buyer AQL 2.5 on first attempt (RFT Dispatch)!", actor="AQL Gatekeeper", severity="success")
        elif body.action == "generate_eway":
            ewb = f"LR TRW-{uuid.uuid4().hex[:5].upper()} · EWB 2410 9941 2088"
            conn.execute("UPDATE style_orders SET lr_eway=?, next_milestone='Dispatched' WHERE id=?", (ewb, order_id))
            log_pulse(conn, f"Generated LR & GST E-Way Bill for {o['style_code']}: {ewb}", actor="Dispatch Desk", severity="success")
        else:  # advance_stage
            new_fin = min(o["order_qty"], o["finished_qty"] + int(o["order_qty"] * 0.25))
            new_pack = min(new_fin, o["packed_qty"] + int(o["order_qty"] * 0.2))
            cartons = min(o["cartons_total"], int(new_pack / max(1, o["pcs_per_carton"])))
            conn.execute(
                "UPDATE style_orders SET cut_qty=order_qty, stitched_qty=order_qty, finished_qty=?, packed_qty=?, cartons_packed=? WHERE id=?",
                (new_fin, new_pack, cartons, order_id),
            )
            log_pulse(conn, f"Updated production progress for {o['style_code']}: {new_fin:,} finished, {new_pack:,} packed", actor="Floor Log", severity="info")

        conn.commit()
        return {"ok": True, "order_id": order_id, "action": body.action}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 7. AI Workforce & Ask TexRFT Copilot
# ---------------------------------------------------------------------------
@app.get("/api/v1/ai/agents")
def list_ai_agents() -> dict[str, Any]:
    conn = get_conn()
    try:
        agents = rows_to_dicts(conn.execute("SELECT * FROM ai_agents").fetchall())
        for a in agents:
            a["capabilities"] = json.loads(a.pop("capabilities_json"))
        return {
            "agents": agents,
            "guardrails": [
                "Pricing & buyer discounts are never automated — every quote waits for owner sign-off.",
                "Corrective dye recipes > 0.25% owf and bulk shade overrides require master dyer approval.",
                "Vendor POs & fabric debit notes are drafted by AI and released only after human approval.",
                "Savings are shown as conservative ranges backed by real 3,200 L/batch rework benchmarks.",
            ],
        }
    finally:
        conn.close()


@app.post("/api/v1/ai/agents/{agent_id}/run")
def trigger_ai_agent(agent_id: str) -> dict[str, Any]:
    conn = get_conn()
    try:
        return run_named_agent(agent_id, conn)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@app.post("/api/v1/copilot/ask")
def ask_copilot(body: CopilotRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        return answer_copilot(body.question, conn)
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 8. Native Model Context Protocol (MCP) Streamable HTTP Endpoint
# ---------------------------------------------------------------------------
@app.get("/mcp/info")
def mcp_info() -> dict[str, Any]:
    return {
        "protocolVersion": MCP_PROTOCOL_VERSION,
        "serverInfo": SERVER_INFO,
        "transports": {
            "streamable_http": "/mcp",
            "stdio_command": "python3 -m backend.mcp_stdio",
        },
        "tools": MCP_TOOLS,
        "resources": MCP_RESOURCES,
        "prompts": MCP_PROMPTS,
    }


@app.post("/mcp")
async def mcp_endpoint(request: Request) -> JSONResponse:
    payload = await request.json()
    conn = get_conn()
    try:
        if isinstance(payload, list):
            results = [handle_mcp_jsonrpc(item, conn) for item in payload]
            return JSONResponse(content=results)
        McpJsonRpcRequest(**payload)
        result = handle_mcp_jsonrpc(payload, conn)
        return JSONResponse(content=result)
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 9. React SPA Static Serving (Production & Unified Preview)
# ---------------------------------------------------------------------------
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("mcp"):
        raise HTTPException(status_code=404, detail="Endpoint not found")
    candidate = FRONTEND_DIST / full_path
    if full_path and candidate.exists() and candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return JSONResponse(
        content={
            "message": "TexRFT AI backend is running. Frontend bundle not built yet.",
            "api_docs": "/api/docs",
            "mcp_info": "/mcp/info",
        }
    )
