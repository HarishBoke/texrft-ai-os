from __future__ import annotations

import json
import urllib.request
import uuid
from typing import Any

from backend.db import _now_iso, get_conn, rows_to_dicts


def list_alert_channels() -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        return rows_to_dicts(conn.execute("SELECT * FROM alert_channels ORDER BY id").fetchall())
    finally:
        conn.close()


def create_alert_channel(
    name: str, channel_type: str, target: str, min_severity: str = "warning"
) -> dict[str, Any]:
    conn = get_conn()
    try:
        cid = f"ALT-{uuid.uuid4().hex[:5].upper()}"
        now = _now_iso()
        conn.execute(
            "INSERT INTO alert_channels VALUES (?,?,?,?,?,?,?)",
            (cid, name, channel_type, target, min_severity, 1, now),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM alert_channels WHERE id=?", (cid,)).fetchone())
    finally:
        conn.close()


def dispatch_alert(
    event_type: str, severity: str, message: str, dry_run: bool = False
) -> list[dict[str, Any]]:
    conn = get_conn()
    dispatches: list[dict[str, Any]] = []
    try:
        channels = rows_to_dicts(
            conn.execute("SELECT * FROM alert_channels WHERE active=1").fetchall()
        )
        sev_rank = {"info": 1, "warning": 2, "critical": 3}
        now = _now_iso()
        for ch in channels:
            if sev_rank.get(severity, 2) < sev_rank.get(ch["min_severity"], 2):
                continue
            status = "simulated_ok"
            detail = f"Queued for {ch['channel_type']} -> {ch['target']}"
            if not dry_run and ch["channel_type"] == "webhook" and ch["target"].startswith("http"):
                try:
                    req = urllib.request.Request(
                        ch["target"],
                        data=json.dumps(
                            {"event": event_type, "severity": severity, "message": message}
                        ).encode("utf-8"),
                        headers={"Content-Type": "application/json"},
                        method="POST",
                    )
                    with urllib.request.urlopen(req, timeout=4) as resp:
                        status = f"delivered_{resp.status}"
                        detail = f"HTTP {resp.status} to webhook"
                except Exception as exc:
                    status = "delivery_failed"
                    detail = str(exc)[:180]

            did = f"DSP-{uuid.uuid4().hex[:6].upper()}"
            conn.execute(
                "INSERT INTO alert_dispatches VALUES (?,?,?,?,?,?,?,?)",
                (did, ch["id"], ch["name"], ch["channel_type"], event_type, severity, f"{message} ({detail})", now),
            )
            dispatches.append(
                {
                    "id": did,
                    "channel": ch["name"],
                    "channel_type": ch["channel_type"],
                    "status": status,
                    "detail": detail,
                }
            )
        conn.commit()
        return dispatches
    finally:
        conn.close()


def list_alert_history(limit: int = 30) -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        return rows_to_dicts(
            conn.execute(
                "SELECT * FROM alert_dispatches ORDER BY created_at DESC, id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        )
    finally:
        conn.close()
