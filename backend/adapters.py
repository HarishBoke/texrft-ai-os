from __future__ import annotations

import uuid
from typing import Any, Literal, Optional
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from backend.alerting import (
    create_alert_channel,
    dispatch_alert,
    list_alert_channels,
    list_alert_history,
)
from backend.auth import require_roles
from backend.db import _now_iso, get_conn, log_pulse, record_audit, rows_to_dicts
from backend.floor_sme import evaluate_process_gate
from backend.llm_provider import get_llm_config, save_llm_config
from backend.rft_engine import compute_4point_score, compute_overview_kpis

router = APIRouter(tags=["Phase 2 & 3 Platform, Edge & ERP Adapters"])


class LlmConfigRequest(BaseModel):
    provider: Literal["deterministic", "ollama", "vllm", "openai_compat"]
    base_url: str = Field(default="http://localhost:11434/v1")
    model: str = Field(default="qwen2.5:7b")
    api_key: Optional[str] = None
    timeout_sec: int = Field(default=12, ge=3, le=60)


class AlertChannelRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    channel_type: Literal["whatsapp", "telegram", "smtp", "webhook"]
    target: str = Field(min_length=3, max_length=200)
    min_severity: Literal["info", "warning", "critical"] = "warning"


class TestAlertRequest(BaseModel):
    event_type: str = "DYE_DELTA_E_DRIFT"
    severity: Literal["info", "warning", "critical"] = "critical"
    message: str = "DB-4091 School Navy drifted to ΔE 1.72 — corrective dose awaiting Master Dyer approval."


class PlcTelemetryRequest(BaseModel):
    machine_id: str = "Soft-Flow Jet J-02"
    batch_id: str = "DB-4091"
    water_hardness_ppm: float = 42.0
    tds_ppm: float = 240.0
    bath_ph: float = 10.7
    liquor_ratio: float = 7.8
    steam_bar: float = 4.9
    temp_peak_c: float = 60.5


class EdgeVisionFrameRequest(BaseModel):
    camera_id: str = "CAM-FRAME-01"
    roll_code: str = "RL-26-8899"
    style_code: str = "SW-12"
    fabric_name: str = "30s Combed Fleece"
    supplier: str = "Bhiwandi Knits"
    length_yd: float = 120.0
    width_in: float = 60.0
    gsm_target: float = 240.0
    gsm_actual: float = 242.0
    detections: list[dict[str, Any]] = Field(
        default_factory=lambda: [
            {"label": "slubs", "meter": 18.4, "confidence": 0.94},
            {"label": "oil_stains", "meter": 54.2, "confidence": 0.91},
        ]
    )


class ErpSyncRequest(BaseModel):
    connector: Literal["tallyprime_xml", "odoo_json", "zoho_books", "sap_odata"]
    entity: Literal["style_orders", "trims_bom"] = "style_orders"


# ---- PHASE 2: LLM & ALERTING ----

@router.get("/api/v1/platform/llm-config")
def api_get_llm_config() -> dict[str, Any]:
    return {"config": get_llm_config()}


@router.put("/api/v1/platform/llm-config")
def api_save_llm_config(
    req: LlmConfigRequest,
    user: dict = Depends(require_roles("owner")),
) -> dict[str, Any]:
    cfg = save_llm_config(req.model_dump())
    conn = get_conn()
    try:
        record_audit(conn, user, "UPDATE_LLM_PROVIDER", "platform", "llm_config", f"Provider={cfg['provider']} model={cfg['model']}")
        conn.commit()
    finally:
        conn.close()
    return {"config": cfg}


@router.get("/api/v1/platform/alerts/channels")
def api_list_alert_channels() -> dict[str, Any]:
    return {"channels": list_alert_channels(), "history": list_alert_history(20)}


@router.post("/api/v1/platform/alerts/channels")
def api_create_alert_channel(
    req: AlertChannelRequest,
    user: dict = Depends(require_roles("owner")),
) -> dict[str, Any]:
    ch = create_alert_channel(req.name, req.channel_type, req.target, req.min_severity)
    conn = get_conn()
    try:
        record_audit(conn, user, "CREATE_ALERT_CHANNEL", "alert_channel", ch["id"], f"{req.channel_type}: {req.name}")
        conn.commit()
    finally:
        conn.close()
    return {"channel": ch}


@router.post("/api/v1/platform/alerts/test")
def api_test_alert(
    req: TestAlertRequest,
    user: dict = Depends(require_roles("owner", "qc_lead", "master_dyer", "floor_supervisor")),
) -> dict[str, Any]:
    dispatches = dispatch_alert(req.event_type, req.severity, req.message, dry_run=True)
    return {"dispatched_count": len(dispatches), "dispatches": dispatches}


# ---- PHASE 2: PROMETHEUS OBSERVABILITY ----

@router.get("/metrics")
def prometheus_metrics() -> Response:
    conn = get_conn()
    try:
        kpis = compute_overview_kpis(conn)
        red_tls = conn.execute(
            "SELECT COUNT(*) FROM traffic_light_audits WHERE light='RED'"
        ).fetchone()[0]
        drifted_dye = conn.execute(
            "SELECT COUNT(*) FROM dye_batches WHERE delta_e > 0.85"
        ).fetchone()[0]
        quarantined_lots = conn.execute(
            "SELECT COUNT(*) FROM lot_genealogy WHERE status='quarantined'"
        ).fetchone()[0]
        lines = [
            "# HELP texrft_plant_rft_pct Overall plant Right-First-Time percentage",
            "# TYPE texrft_plant_rft_pct gauge",
            f"texrft_plant_rft_pct {kpis['plant_rft_pct']}",
            "# HELP texrft_dye_rft_pct Dye-house Right-First-Time percentage",
            "# TYPE texrft_dye_rft_pct gauge",
            f"texrft_dye_rft_pct {kpis['dye_rft_pct']}",
            "# HELP texrft_avg_dhu_pct Shop-floor average Defects per Hundred Units",
            "# TYPE texrft_avg_dhu_pct gauge",
            f"texrft_avg_dhu_pct {kpis['avg_dhu_pct']}",
            "# HELP texrft_water_saved_kl Monthly water saved in kiloliters",
            "# TYPE texrft_water_saved_kl gauge",
            f"texrft_water_saved_kl {kpis['water_saved_kl']}",
            "# HELP texrft_red_traffic_light_total Active RED 7-piece inline QC audits",
            "# TYPE texrft_red_traffic_light_total gauge",
            f"texrft_red_traffic_light_total {red_tls}",
            "# HELP texrft_drifted_dye_batches_total Dye batches with Delta E > 0.85",
            "# TYPE texrft_drifted_dye_batches_total gauge",
            f"texrft_drifted_dye_batches_total {drifted_dye}",
            "# HELP texrft_quarantined_lots_total Quarantined genealogy lots",
            "# TYPE texrft_quarantined_lots_total gauge",
            f"texrft_quarantined_lots_total {quarantined_lots}",
        ]
        return Response(content="\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")
    finally:
        conn.close()


# ---- PHASE 3: EDGE HARDWARE INGESTION ----

@router.post("/api/v1/integrations/edge/plc-telemetry")
def ingest_plc_telemetry(
    req: PlcTelemetryRequest,
    user: dict = Depends(require_roles("owner", "master_dyer")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        prc_id = f"PLC-{uuid.uuid4().hex[:5].upper()}"
        gate_status, gate_notes = evaluate_process_gate(
            req.water_hardness_ppm, req.tds_ppm, req.bath_ph, req.liquor_ratio
        )
        now = _now_iso()
        conn.execute(
            "INSERT INTO dye_process_logs VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (
                prc_id,
                req.batch_id,
                req.water_hardness_ppm,
                req.tds_ppm,
                req.bath_ph,
                req.liquor_ratio,
                req.steam_bar,
                req.temp_peak_c,
                gate_status,
                f"[PLC {req.machine_id}] {gate_notes}",
                now,
            ),
        )
        conn.execute(
            "UPDATE dye_batches SET bath_ph=?, bath_temp_c=?, liquor_ratio=?, updated_at=? WHERE id=?",
            (req.bath_ph, req.temp_peak_c, req.liquor_ratio, now, req.batch_id),
        )
        if gate_status != "PASS":
            dispatch_alert("PLC_PROCESS_DRIFT", "warning" if gate_status == "WARN" else "critical", f"{req.machine_id} ({req.batch_id}): {gate_notes}", dry_run=True)
            log_pulse(conn, f"PLC MQTT {req.machine_id} ({req.batch_id}): {gate_status} — {gate_notes}", actor="Edge PLC", severity="warning")
        record_audit(conn, user, "EDGE_PLC_INGEST", "dye_process", prc_id, f"{req.machine_id} -> {req.batch_id} ({gate_status})")
        conn.commit()
        return {"ok": True, "id": prc_id, "gate_status": gate_status, "gate_notes": gate_notes}
    finally:
        conn.close()


@router.post("/api/v1/integrations/edge/vision-frame")
def ingest_edge_vision_frame(
    req: EdgeVisionFrameRequest,
    user: dict = Depends(require_roles("owner", "qc_lead")),
) -> dict[str, Any]:
    counts: dict[str, int] = {"holes": 0, "slubs": 0, "oil_stains": 0, "barre": 0, "shade_drift": 0}
    for det in req.detections:
        lbl = str(det.get("label", "slubs"))
        counts[lbl] = counts.get(lbl, 0) + 1
    pts, grade, decision = compute_4point_score(req.length_yd, req.width_in, counts)
    conn = get_conn()
    try:
        rid = f"ROLL-{uuid.uuid4().hex[:5].upper()}"
        now = _now_iso()
        import json
        conn.execute(
            "INSERT INTO fabric_rolls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                rid,
                req.roll_code,
                req.style_code,
                req.fabric_name,
                req.supplier,
                req.length_yd,
                req.width_in,
                req.gsm_target,
                req.gsm_actual,
                2.0,
                pts,
                grade,
                json.dumps(counts),
                decision,
                now,
            ),
        )
        if decision == "Quarantined":
            dispatch_alert("VISION_ROLL_QUARANTINED", "critical", f"Camera {req.camera_id} quarantined {req.roll_code} ({pts} pts/100 sq.yd)", dry_run=True)
        record_audit(conn, user, "EDGE_VISION_INGEST", "fabric_roll", rid, f"{req.camera_id} -> {req.roll_code} ({pts} pts, {decision})")
        conn.commit()
        return {"ok": True, "roll_id": rid, "points_per_100_sqyd": pts, "grade": grade, "decision": decision, "defect_counts": counts}
    finally:
        conn.close()


# ---- PHASE 3: PLUGGABLE ERP CONNECTORS (TALLYPRIME XML / ODOO JSON) ----

@router.get("/api/v1/integrations/erp/connectors")
def list_erp_connectors() -> dict[str, Any]:
    return {
        "connectors": [
            {"id": "tallyprime_xml", "name": "TallyPrime (XML / HTTP Port 9000)", "protocol": "XML Envelope", "status": "ready"},
            {"id": "odoo_json", "name": "Odoo Manufacturing / ERP (JSON-RPC)", "protocol": "JSON-RPC 2.0", "status": "ready"},
            {"id": "zoho_books", "name": "Zoho Books / Inventory", "protocol": "REST OAuth2", "status": "configurable"},
            {"id": "sap_odata", "name": "SAP S/4HANA (OData v4)", "protocol": "OData REST", "status": "configurable"},
        ],
        "edge_agents": [
            {"name": "Datacolor / X-Rite Spectro Auto-Watcher", "script": "edge/spectro_watcher.py", "endpoint": "/api/v1/dyeing/upload-spectro"},
            {"name": "Dye-Jet PLC / Mosquitto MQTT Bridge", "script": "edge/plc_mqtt_bridge.py", "endpoint": "/api/v1/integrations/edge/plc-telemetry"},
            {"name": "4-Point Vision ONNX Camera Agent", "script": "edge/vision_onnx_agent.py", "endpoint": "/api/v1/integrations/edge/vision-frame"},
        ],
    }


@router.post("/api/v1/integrations/erp/sync")
def generate_erp_sync_payload(
    req: ErpSyncRequest,
    user: dict = Depends(require_roles("owner", "merchandiser")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        if req.entity == "style_orders":
            rows = rows_to_dicts(conn.execute("SELECT id, style_code, style_name, buyer, order_qty, order_value_inr, ex_factory_date FROM style_orders").fetchall())
        else:
            rows = rows_to_dicts(conn.execute("SELECT * FROM trims_bom").fetchall())

        if req.connector == "tallyprime_xml":
            vouchers = []
            for r in rows[:5]:
                ref = escape(str(r.get("style_code", r.get("id", ""))))
                party = escape(str(r.get("buyer", r.get("supplier", "Mill Vendor"))))
                amt = int(r.get("order_value_inr", int(float(r.get("qty_required", 1)) * float(r.get("rate_inr", 1)))))
                vouchers.append(
                    f"      <TALLYMESSAGE><VOUCHER VCHTYPE=\"Sales Order\" ACTION=\"Create\">"
                    f"<REFERENCE>{ref}</REFERENCE><PARTYLEDGERNAME>{party}</PARTYLEDGERNAME>"
                    f"<AMOUNT>{amt}</AMOUNT></VOUCHER></TALLYMESSAGE>"
                )
            xml_body = (
                "<ENVELOPE>\n  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>\n"
                "  <BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC>\n"
                "    <REQUESTDATA>\n" + "\n".join(vouchers) + "\n    </REQUESTDATA>\n"
                "  </IMPORTDATA></BODY>\n</ENVELOPE>"
            )
            preview = xml_body
        else:
            preview = {
                "jsonrpc": "2.0",
                "connector": req.connector,
                "entity": req.entity,
                "record_count": len(rows),
                "records": rows[:5],
            }

        record_audit(conn, user, "ERP_SYNC_EXPORT", "erp_connector", req.connector, f"Generated {req.entity} sync payload ({len(rows)} records)")
        conn.commit()
        return {"ok": True, "connector": req.connector, "entity": req.entity, "record_count": len(rows), "payload": preview}
    finally:
        conn.close()
