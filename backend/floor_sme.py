from __future__ import annotations

import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException

from backend.auth import require_roles
from backend.db import _now_iso, get_conn, log_pulse, record_audit, rows_to_dicts
from backend.models import (
    CreateComplianceTestRequest,
    CreateDyeProcessLogRequest,
    CreateGenealogyRequest,
    CreateLabDipRequest,
    CreateReleaseGateRequest,
    CreateTrafficLightRequest,
    LabDipDecisionRequest,
    QuarantineLotRequest,
)

router = APIRouter(prefix="/api/v1/floor-sme", tags=["Phase 1 Textile Floor SME"])


def evaluate_process_gate(
    water_hardness_ppm: float, tds_ppm: float, bath_ph: float, liquor_ratio: float
) -> tuple[str, str]:
    issues: list[str] = []
    block = False
    if water_hardness_ppm > 50:
        issues.append(f"Water hardness {water_hardness_ppm} ppm exceeds 50 ppm CaCO3 limit")
        if water_hardness_ppm > 60:
            block = True
    if tds_ppm > 450:
        issues.append(f"High TDS ({tds_ppm} ppm) risks salt/alkali precipitation")
    if bath_ph < 4.5 or bath_ph > 11.5:
        issues.append(f"Bath pH {bath_ph} outside safe dyeing window")
        block = True
    if liquor_ratio > 10.0:
        issues.append(f"Liquor ratio 1:{liquor_ratio} risks pale shade drift")

    if block:
        return "BLOCK", " · ".join(issues)
    if issues:
        return "WARN", " · ".join(issues)
    return "PASS", "Water hardness, TDS, pH & liquor ratio within RFT specification"


def evaluate_cut_release(
    de_lc: float,
    de_rc: float,
    warp_shrink: float,
    weft_shrink: float,
    gsm_target: float,
    gsm_actual: float,
    marker_synced: bool,
) -> tuple[str, str]:
    max_csc = max(de_lc, de_rc)
    gsm_var_pct = abs(gsm_actual - gsm_target) / gsm_target * 100.0
    max_shrink = max(abs(warp_shrink), abs(weft_shrink))

    if max_csc > 0.50:
        return "Hold", "blocked_csc"
    if max_shrink > 3.0 and not marker_synced:
        return "Band B1", "blocked_shrinkage"
    if gsm_var_pct > 5.0 and not marker_synced:
        return "Band B1", "pending"

    band = "Band A1" if max_csc <= 0.35 else "Band A2"
    return band, "released"


def classify_traffic_light(defects_found: int) -> tuple[str, str]:
    if defects_found == 0:
        return "GREEN", "Continue production · Next 7-piece roving check in 2 hrs"
    if defects_found == 1:
        return "YELLOW", "Supervisor 5-min operator coaching & re-audit in 60 min"
    return "RED", "STOP operation · Fix root cause & 100% inspect last 30 pcs"


@router.get("/summary")
def get_floor_sme_summary(query: Optional[str] = None) -> dict[str, Any]:
    conn = get_conn()
    try:
        if query and query.strip():
            like = f"%{query.strip()}%"
            genealogy = rows_to_dicts(
                conn.execute(
                    """
                    SELECT * FROM lot_genealogy
                    WHERE yarn_lot_id LIKE ? OR greige_roll_id LIKE ? OR dye_batch_id LIKE ?
                       OR fabric_roll_id LIKE ? OR cut_lot_id LIKE ? OR style_code LIKE ? OR carton_batch LIKE ?
                    ORDER BY id DESC
                    """,
                    (like, like, like, like, like, like, like),
                ).fetchall()
            )
        else:
            genealogy = rows_to_dicts(
                conn.execute("SELECT * FROM lot_genealogy ORDER BY id DESC").fetchall()
            )

        lab_dips = rows_to_dicts(
            conn.execute("SELECT * FROM lab_dips ORDER BY id DESC").fetchall()
        )
        process_logs = rows_to_dicts(
            conn.execute("SELECT * FROM dye_process_logs ORDER BY id DESC").fetchall()
        )
        release_gates = rows_to_dicts(
            conn.execute("SELECT * FROM fabric_release_gates ORDER BY id DESC").fetchall()
        )
        traffic_light = rows_to_dicts(
            conn.execute("SELECT * FROM traffic_light_audits ORDER BY created_at DESC, id DESC").fetchall()
        )
        compliance = rows_to_dicts(
            conn.execute("SELECT * FROM compliance_tests ORDER BY id DESC").fetchall()
        )

        red_count = sum(1 for t in traffic_light if t["light"] == "RED")
        yellow_count = sum(1 for t in traffic_light if t["light"] == "YELLOW")
        green_count = sum(1 for t in traffic_light if t["light"] == "GREEN")
        metamerism_alerts = sum(1 for l in lab_dips if l["metamerism_flag"])
        blocked_rolls = sum(1 for g in release_gates if g["cut_release_status"] != "released")
        quarantined_lots = sum(1 for g in genealogy if g["status"] == "quarantined")

        return {
            "kpis": {
                "tracked_lots": len(genealogy),
                "quarantined_lots": quarantined_lots,
                "metamerism_alerts": metamerism_alerts,
                "blocked_cut_rolls": blocked_rolls,
                "tls_red": red_count,
                "tls_yellow": yellow_count,
                "tls_green": green_count,
                "compliance_pass_pct": round(
                    sum(1 for c in compliance if c["result"] == "PASS") / max(len(compliance), 1) * 100,
                    1,
                ),
            },
            "genealogy": genealogy,
            "lab_dips": lab_dips,
            "process_logs": process_logs,
            "release_gates": release_gates,
            "traffic_light": traffic_light,
            "compliance_tests": compliance,
        }
    finally:
        conn.close()


@router.post("/genealogy")
def create_genealogy_lot(
    req: CreateGenealogyRequest,
    user: dict = Depends(require_roles("owner", "qc_lead", "master_dyer", "merchandiser")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        lot_id = f"GEN-{uuid.uuid4().hex[:6].upper()}"
        now = _now_iso()
        conn.execute(
            "INSERT INTO lot_genealogy VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                lot_id,
                req.yarn_lot_id,
                req.yarn_supplier,
                req.greige_roll_id,
                req.dye_batch_id,
                req.fabric_roll_id,
                req.cut_lot_id,
                req.style_code,
                req.carton_batch,
                "active",
                "",
                now,
            ),
        )
        record_audit(conn, user, "CREATE_GENEALOGY", "lot_genealogy", lot_id, f"Linked {req.yarn_lot_id} -> {req.dye_batch_id} -> {req.fabric_roll_id}")
        conn.commit()
        row = dict(conn.execute("SELECT * FROM lot_genealogy WHERE id=?", (lot_id,)).fetchone())
        return {"lot": row}
    finally:
        conn.close()


@router.post("/genealogy/{lot_id}/quarantine")
def quarantine_genealogy_lot(
    lot_id: str,
    req: QuarantineLotRequest,
    user: dict = Depends(require_roles("owner", "qc_lead", "master_dyer")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM lot_genealogy WHERE id=?", (lot_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Genealogy lot not found")
        yarn_lot = row["yarn_lot_id"]
        now = _now_iso()
        if req.cascade_yarn_lot:
            cur = conn.execute(
                "UPDATE lot_genealogy SET status='quarantined', quarantine_reason=?, updated_at=? WHERE yarn_lot_id=?",
                (req.reason, now, yarn_lot),
            )
            affected = cur.rowcount
        else:
            cur = conn.execute(
                "UPDATE lot_genealogy SET status='quarantined', quarantine_reason=?, updated_at=? WHERE id=?",
                (req.reason, now, lot_id),
            )
            affected = cur.rowcount
        log_pulse(
            conn,
            f"Genealogy Quarantine: {affected} lot(s) under {yarn_lot} placed on HOLD ({req.reason})",
            actor=user["name"],
            severity="critical",
        )
        record_audit(
            conn,
            user,
            "QUARANTINE_LOT_GENEALOGY",
            "lot_genealogy",
            lot_id,
            f"Quarantined {affected} lot(s) for {yarn_lot}: {req.reason}",
        )
        conn.commit()
        return {"status": "quarantined", "affected_lots": affected, "yarn_lot_id": yarn_lot}
    finally:
        conn.close()


@router.post("/lab-dips")
def create_lab_dip(
    req: CreateLabDipRequest,
    user: dict = Depends(require_roles("owner", "master_dyer", "merchandiser")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        ld_id = f"LD-{uuid.uuid4().hex[:5].upper()}"
        vals = [req.delta_e_d65, req.delta_e_tl84, req.delta_e_cwf]
        meta_idx = round(max(vals) - min(vals), 2)
        meta_flag = 1 if meta_idx > 0.35 else 0
        now = _now_iso()
        conn.execute(
            "INSERT INTO lab_dips VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                ld_id,
                req.style_code,
                req.shade_name,
                req.buyer,
                req.option_code,
                req.delta_e_d65,
                req.delta_e_tl84,
                req.delta_e_cwf,
                meta_idx,
                meta_flag,
                "submitted",
                0,
                now,
            ),
        )
        if meta_flag:
            log_pulse(
                conn,
                f"Metamerism Warning on {ld_id} ({req.style_code} {req.shade_name}): D65/TL84/CWF spread {meta_idx} > 0.35",
                actor="AI Agent",
                severity="warning",
            )
        record_audit(conn, user, "CREATE_LAB_DIP", "lab_dip", ld_id, f"{req.style_code} {req.option_code} Metamerism={meta_idx}")
        conn.commit()
        return {"lab_dip": dict(conn.execute("SELECT * FROM lab_dips WHERE id=?", (ld_id,)).fetchone())}
    finally:
        conn.close()


@router.post("/lab-dips/{lab_dip_id}/decision")
def decide_lab_dip(
    lab_dip_id: str,
    req: LabDipDecisionRequest,
    user: dict = Depends(require_roles("owner", "master_dyer", "merchandiser")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM lab_dips WHERE id=?", (lab_dip_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lab dip not found")
        lock = 1 if req.status == "approved" else 0
        conn.execute(
            "UPDATE lab_dips SET status=?, bulk_recipe_locked=?, updated_at=? WHERE id=?",
            (req.status, lock, _now_iso(), lab_dip_id),
        )
        record_audit(conn, user, f"LAB_DIP_{req.status.upper()}", "lab_dip", lab_dip_id, f"Bulk recipe locked={bool(lock)}")
        conn.commit()
        return {"lab_dip": dict(conn.execute("SELECT * FROM lab_dips WHERE id=?", (lab_dip_id,)).fetchone())}
    finally:
        conn.close()


@router.post("/process-checks")
def create_process_check(
    req: CreateDyeProcessLogRequest,
    user: dict = Depends(require_roles("owner", "master_dyer")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        prc_id = f"PRC-{uuid.uuid4().hex[:5].upper()}"
        gate_status, gate_notes = evaluate_process_gate(
            req.water_hardness_ppm, req.tds_ppm, req.bath_ph, req.liquor_ratio
        )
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
                gate_notes,
                _now_iso(),
            ),
        )
        if gate_status != "PASS":
            log_pulse(conn, f"Dye Water/pH Gate {gate_status} on {req.batch_id}: {gate_notes}", actor="AI Agent", severity="warning")
        record_audit(conn, user, "LOG_DYE_PROCESS_GATE", "dye_process", prc_id, f"{req.batch_id} -> {gate_status}")
        conn.commit()
        return {"process_log": dict(conn.execute("SELECT * FROM dye_process_logs WHERE id=?", (prc_id,)).fetchone())}
    finally:
        conn.close()


@router.post("/release-gates")
def create_release_gate(
    req: CreateReleaseGateRequest,
    user: dict = Depends(require_roles("owner", "qc_lead", "floor_supervisor")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        gate_id = f"FRG-{uuid.uuid4().hex[:5].upper()}"
        band, status = evaluate_cut_release(
            req.delta_e_left_center,
            req.delta_e_right_center,
            req.warp_shrinkage_pct,
            req.weft_shrinkage_pct,
            req.gsm_target,
            req.gsm_actual,
            req.marker_synced,
        )
        conn.execute(
            "INSERT INTO fabric_release_gates VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                gate_id,
                req.roll_code,
                req.style_code,
                req.delta_e_left_center,
                req.delta_e_right_center,
                band,
                req.warp_shrinkage_pct,
                req.weft_shrinkage_pct,
                req.gsm_target,
                req.gsm_actual,
                1 if req.marker_synced else 0,
                status,
                _now_iso(),
            ),
        )
        record_audit(conn, user, "CREATE_CUT_RELEASE_GATE", "fabric_release_gate", gate_id, f"{req.roll_code} -> {band} / {status}")
        conn.commit()
        return {"release_gate": dict(conn.execute("SELECT * FROM fabric_release_gates WHERE id=?", (gate_id,)).fetchone())}
    finally:
        conn.close()


@router.post("/release-gates/{gate_id}/sync-marker")
def sync_marker_and_release(
    gate_id: str,
    user: dict = Depends(require_roles("owner", "qc_lead")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM fabric_release_gates WHERE id=?", (gate_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Release gate not found")
        if max(row["delta_e_left_center"], row["delta_e_right_center"]) > 0.50:
            raise HTTPException(
                status_code=400,
                detail="Cannot release roll for cutting: Center-Selvedge-Center ΔE exceeds 0.50 tolerance.",
            )
        conn.execute(
            "UPDATE fabric_release_gates SET marker_synced=1, cut_release_status='released', updated_at=? WHERE id=?",
            (_now_iso(), gate_id),
        )
        record_audit(conn, user, "SYNC_MARKER_RELEASE_CUT", "fabric_release_gate", gate_id, f"CAD shrinkage allowance synced for {row['roll_code']}")
        conn.commit()
        return {"release_gate": dict(conn.execute("SELECT * FROM fabric_release_gates WHERE id=?", (gate_id,)).fetchone())}
    finally:
        conn.close()


@router.post("/traffic-light")
def log_traffic_light(
    req: CreateTrafficLightRequest,
    user: dict = Depends(require_roles("owner", "qc_lead", "floor_supervisor")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        # Idempotent offline sync support
        if req.client_offline_id:
            existing = conn.execute(
                "SELECT * FROM traffic_light_audits WHERE client_offline_id=?",
                (req.client_offline_id,),
            ).fetchone()
            if existing:
                return {"audit": dict(existing), "deduplicated": True}

        audit_id = f"TLS-{uuid.uuid4().hex[:5].upper()}"
        light, action_req = classify_traffic_light(req.defects_found)
        conn.execute(
            "INSERT INTO traffic_light_audits VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                audit_id,
                req.line_id,
                req.operator_name,
                req.operation_name,
                req.style_code,
                req.pieces_checked,
                req.defects_found,
                req.defect_notes,
                light,
                action_req,
                user["name"],
                req.client_offline_id,
                _now_iso(),
            ),
        )
        if light == "RED":
            log_pulse(
                conn,
                f"RED Traffic-Light QC on {req.line_id} ({req.operator_name} · {req.operation_name}): {req.defects_found}/{req.pieces_checked} defects — operation stopped",
                actor=user["name"],
                severity="critical",
            )
        record_audit(conn, user, f"LOG_TLS_{light}", "traffic_light_audit", audit_id, f"{req.line_id} {req.operator_name}: {req.defects_found}/{req.pieces_checked}")
        conn.commit()
        return {"audit": dict(conn.execute("SELECT * FROM traffic_light_audits WHERE id=?", (audit_id,)).fetchone()), "deduplicated": False}
    finally:
        conn.close()


@router.post("/compliance-tests")
def create_compliance_test(
    req: CreateComplianceTestRequest,
    user: dict = Depends(require_roles("owner", "qc_lead")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        test_id = f"CMP-{uuid.uuid4().hex[:5].upper()}"
        conn.execute(
            "INSERT INTO compliance_tests VALUES (?,?,?,?,?,?,?,?,?)",
            (
                test_id,
                req.style_code,
                req.standard,
                req.category,
                req.measured_value,
                req.spec_limit,
                req.result,
                req.lab_name,
                _now_iso(),
            ),
        )
        record_audit(conn, user, "LOG_COMPLIANCE_TEST", "compliance_test", test_id, f"{req.style_code} {req.standard} -> {req.result}")
        conn.commit()
        return {"test": dict(conn.execute("SELECT * FROM compliance_tests WHERE id=?", (test_id,)).fetchone())}
    finally:
        conn.close()
