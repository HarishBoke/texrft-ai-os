from __future__ import annotations

import asyncio
import json
import random
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Response, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from backend.alerting import dispatch_alert
from backend.auth import require_roles
from backend.db import _now_iso, get_conn, record_audit, rows_to_dicts

router = APIRouter(tags=["Real-Time Machine Telemetry & Data Engineering"])

MACHINE_PROFILES: list[dict[str, Any]] = [
    {
        "machine_id": "JET-01",
        "machine_name": "Thies Soft-Flow Dye Jet 1",
        "machine_type": "Dyeing Jet",
        "protocol": "OPC-UA -> MQTT",
        "style_code": "SW-12",
        "batch_id": "DB-4091",
        "base": {"temp_c": 60.5, "bath_ph": 10.6, "pressure_bar": 3.4, "liquor_ratio": 7.6, "delta_e_pred": 0.62},
    },
    {
        "machine_id": "JET-02",
        "machine_name": "Fong's High-Temp Dye Jet 2",
        "machine_type": "Dyeing Jet",
        "protocol": "Modbus TCP -> MQTT",
        "style_code": "RS-22",
        "batch_id": "DB-4092",
        "base": {"temp_c": 128.5, "bath_ph": 5.4, "pressure_bar": 4.8, "liquor_ratio": 6.4, "delta_e_pred": 0.78},
    },
    {
        "machine_id": "STENTER-01",
        "machine_name": "Bruckner Heat-Set Stenter",
        "machine_type": "Finishing Stenter",
        "protocol": "OPC-UA -> MQTT",
        "style_code": "RP-14",
        "batch_id": "RL-26-8810",
        "base": {"temp_c": 182.0, "speed_mpm": 26.5, "moisture_pct": 5.2, "gsm_live": 116.0, "shrinkage_pred_pct": 1.6},
    },
    {
        "machine_id": "LOOM-04",
        "machine_name": "Picanol Air-Jet Loom 04",
        "machine_type": "Weaving Loom",
        "protocol": "Ethernet/IP -> MQTT",
        "style_code": "RP-14",
        "batch_id": "GR-8810",
        "base": {"rpm": 780.0, "efficiency_pct": 91.2, "warp_stops_hr": 0.8, "weft_stops_hr": 1.1},
    },
    {
        "machine_id": "VISION-01",
        "machine_name": "4-Point Inspection Frame Cam 1",
        "machine_type": "Vision QC Frame",
        "protocol": "RTSP ONNX Edge",
        "style_code": "SW-12",
        "batch_id": "RL-26-8841",
        "base": {"speed_mpm": 18.0, "roll_meter": 64.0, "pts_per_100sqyd": 14.2, "defects_detected": 2},
    },
    {
        "machine_id": "SEAM-02",
        "machine_name": "Hot-Melt Seam-Tape Line 2",
        "machine_type": "Seam Sealing",
        "protocol": "Modbus RTU -> MQTT",
        "style_code": "RS-22",
        "batch_id": "L-STITCH-2",
        "base": {"temp_c": 415.0, "roller_bar": 3.8, "speed_mpm": 4.2, "bond_n_25mm": 22.4},
    },
]


class TelemetryHub:
    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()
        self.latest_frames: dict[str, dict[str, Any]] = {}
        self.ingested_total: int = 0
        self.anomalies_total: int = 0

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        msg = json.dumps(payload)
        for ws in list(self.clients):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)


hub = TelemetryHub()


def detect_machine_anomaly(machine_type: str, metrics: dict[str, float]) -> tuple[bool, str]:
    reasons: list[str] = []
    if machine_type == "Dyeing Jet":
        if metrics.get("delta_e_pred", 0) > 0.85:
            reasons.append(f"Predicted ΔE {metrics['delta_e_pred']} > 0.85 threshold")
        ph = metrics.get("bath_ph", 7.0)
        if ph > 11.4 or ph < 4.5:
            reasons.append(f"Bath pH {ph} out of dyeing window")
    elif machine_type == "Finishing Stenter":
        if metrics.get("temp_c", 180) > 195:
            reasons.append(f"Stenter chamber overheat {metrics['temp_c']}°C (>195°C)")
        if metrics.get("shrinkage_pred_pct", 0) > 3.0:
            reasons.append(f"Predicted shrinkage {metrics['shrinkage_pred_pct']}% > 3.0%")
    elif machine_type == "Weaving Loom":
        if metrics.get("efficiency_pct", 90) < 82.0:
            reasons.append(f"Loom efficiency dropped to {metrics['efficiency_pct']}%")
    elif machine_type == "Vision QC Frame":
        if metrics.get("pts_per_100sqyd", 0) > 24.0:
            reasons.append(f"4-Point score {metrics['pts_per_100sqyd']} exceeds 24 pts limit")
    elif machine_type == "Seam Sealing":
        if metrics.get("bond_n_25mm", 22) < 20.0:
            reasons.append(f"Seam-tape bond {metrics['bond_n_25mm']} N/25mm < 20 N spec")
    return (len(reasons) > 0, " · ".join(reasons))


def generate_live_tick() -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
    frames: list[dict[str, Any]] = []
    for prof in MACHINE_PROFILES:
        m: dict[str, float] = {}
        for k, v in prof["base"].items():
            jitter = max(abs(v) * 0.015, 0.04)
            m[k] = round(v + random.uniform(-jitter, jitter), 2)
        if prof["machine_id"] == "VISION-01":
            prev_m = hub.latest_frames.get("VISION-01", {}).get("metrics", {}).get("roll_meter", 64.0)
            m["roll_meter"] = round((float(prev_m) + 1.2) % 120.0, 1)
            m["defects_detected"] = int(prof["base"]["defects_detected"])
        flag, reason = detect_machine_anomaly(prof["machine_type"], m)
        frame = {
            "machine_id": prof["machine_id"],
            "machine_name": prof["machine_name"],
            "machine_type": prof["machine_type"],
            "protocol": prof["protocol"],
            "style_code": prof["style_code"],
            "batch_id": prof["batch_id"],
            "metrics": m,
            "anomaly": flag,
            "anomaly_reason": reason,
            "timestamp": now,
        }
        hub.latest_frames[prof["machine_id"]] = frame
        frames.append(frame)
    hub.ingested_total += len(frames)
    hub.anomalies_total += sum(1 for f in frames if f["anomaly"])
    return frames


class MachineIngestRequest(BaseModel):
    machine_id: str = Field(default="JET-01")
    machine_name: str = Field(default="Thies Soft-Flow Dye Jet 1")
    machine_type: str = Field(default="Dyeing Jet")
    protocol: str = Field(default="OPC-UA -> MQTT")
    style_code: str = Field(default="SW-12")
    batch_id: str = Field(default="DB-4091")
    metrics: dict[str, float] = Field(
        default_factory=lambda: {
            "temp_c": 63.4,
            "bath_ph": 11.6,
            "pressure_bar": 3.5,
            "liquor_ratio": 8.4,
            "delta_e_pred": 1.38,
        }
    )


@router.get("/api/v1/telemetry/snapshot")
def get_telemetry_snapshot() -> dict[str, Any]:
    frames = list(hub.latest_frames.values()) if hub.latest_frames else generate_live_tick()
    conn = get_conn()
    try:
        persisted = conn.execute("SELECT COUNT(*) FROM machine_telemetry").fetchone()[0]
        recent = rows_to_dicts(
            conn.execute("SELECT * FROM machine_telemetry ORDER BY id DESC LIMIT 15").fetchall()
        )
    finally:
        conn.close()
    return {
        "machines": frames,
        "pipeline": {
            "bronze_events_streamed": hub.ingested_total + persisted,
            "persisted_rows": persisted,
            "active_ws_clients": len(hub.clients),
            "anomalies_detected": hub.anomalies_total + sum(1 for r in recent if r["anomaly_flag"]),
            "architecture": "Edge OPC-UA/Modbus/RTSP -> MQTT/Kafka -> Python Stream Worker -> TimescaleDB + Parquet/Iceberg",
        },
        "recent_persisted": recent,
    }


@router.post("/api/v1/telemetry/ingest")
async def ingest_machine_telemetry(
    req: MachineIngestRequest,
    user: dict = Depends(require_roles("owner", "master_dyer", "qc_lead", "floor_supervisor")),
) -> dict[str, Any]:
    flag, reason = detect_machine_anomaly(req.machine_type, req.metrics)
    now_iso = _now_iso()
    frame = {
        "machine_id": req.machine_id,
        "machine_name": req.machine_name,
        "machine_type": req.machine_type,
        "protocol": req.protocol,
        "style_code": req.style_code,
        "batch_id": req.batch_id,
        "metrics": req.metrics,
        "anomaly": flag,
        "anomaly_reason": reason,
        "timestamp": datetime.now(timezone.utc).strftime("%H:%M:%S UTC"),
    }
    hub.latest_frames[req.machine_id] = frame
    hub.ingested_total += 1
    if flag:
        hub.anomalies_total += 1

    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO machine_telemetry (machine_id, machine_name, machine_type, protocol, metrics_json, anomaly_flag, anomaly_reason, recorded_at) VALUES (?,?,?,?,?,?,?,?)",
            (
                req.machine_id,
                req.machine_name,
                req.machine_type,
                req.protocol,
                json.dumps(req.metrics),
                1 if flag else 0,
                reason,
                now_iso,
            ),
        )
        record_audit(conn, user, "TELEMETRY_INGEST", "machine", req.machine_id, f"anomaly={flag} {reason}")
        conn.commit()
    finally:
        conn.close()

    if flag:
        dispatch_alert(
            "MACHINE_TELEMETRY_ANOMALY",
            "critical",
            f"{req.machine_id} ({req.machine_name}): {reason}",
            dry_run=True,
        )

    await hub.broadcast({"type": "ingest", "machines": list(hub.latest_frames.values()), "event": frame})
    return {"ok": True, "frame": frame}


@router.get("/api/v1/telemetry/export.ndjson")
def export_telemetry_ndjson() -> Response:
    """Lakehouse-ready Newline-Delimited JSON export for DuckDB, Apache Iceberg, BigQuery, or Snowflake."""
    conn = get_conn()
    try:
        rows = rows_to_dicts(conn.execute("SELECT * FROM machine_telemetry ORDER BY id DESC LIMIT 500").fetchall())
    finally:
        conn.close()
    if not rows:
        frames = generate_live_tick()
        body = "\n".join(json.dumps(f) for f in frames) + "\n"
    else:
        body = "\n".join(
            json.dumps({**r, "metrics": json.loads(r["metrics_json"])}) for r in rows
        ) + "\n"
    return Response(
        content=body,
        media_type="application/x-ndjson",
        headers={"Content-Disposition": 'attachment; filename="texrft_machine_telemetry.ndjson"'},
    )


@router.websocket("/ws/telemetry")
async def websocket_telemetry(ws: WebSocket) -> None:
    await hub.connect(ws)
    try:
        while True:
            frames = generate_live_tick()
            await ws.send_text(
                json.dumps(
                    {
                        "type": "tick",
                        "machines": frames,
                        "streamed_total": hub.ingested_total,
                        "anomalies_total": hub.anomalies_total,
                    }
                )
            )
            await asyncio.sleep(2.0)
    except WebSocketDisconnect:
        hub.disconnect(ws)
    except Exception:
        hub.disconnect(ws)
