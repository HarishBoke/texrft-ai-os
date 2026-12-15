from __future__ import annotations

import json
import math
import os
import sqlite3
from typing import Any

import httpx

from backend.db import log_pulse, rows_to_dicts
from backend.models import (
    CorrectiveAction,
    ShadePredictionRequest,
    ShadePredictionResponse,
)


def compute_delta_e_76(
    l1: float, a1: float, b1: float, l2: float, a2: float, b2: float
) -> float:
    return round(math.sqrt((l2 - l1) ** 2 + (a2 - a1) ** 2 + (b2 - b1) ** 2), 2)


def compute_delta_e_cmc(
    l1: float, a1: float, b1: float, l2: float, a2: float, b2: float
) -> float:
    """Textile-standard CMC(2:1) perceptual color difference."""
    dl = l2 - l1
    c1 = math.sqrt(a1 * a1 + b1 * b1)
    c2 = math.sqrt(a2 * a2 + b2 * b2)
    dc = c2 - c1
    dh_sq = max(0.0, (a2 - a1) ** 2 + (b2 - b1) ** 2 - dc * dc)
    dh = math.sqrt(dh_sq)

    sl = 0.511 if l1 < 16.0 else (0.040975 * l1) / (1.0 + 0.01765 * l1)
    sc = (0.0638 * c1) / (1.0 + 0.0131 * c1) + 0.638
    h1 = math.degrees(math.atan2(b1, a1)) % 360.0
    f = math.sqrt((c1**4) / (c1**4 + 1900.0)) if c1 > 0 else 0.0
    if 164.0 <= h1 <= 345.0:
        t = 0.56 + abs(0.2 * math.cos(math.radians(h1 + 168.0)))
    else:
        t = 0.36 + abs(0.4 * math.cos(math.radians(h1 + 35.0)))
    sh = sc * (f * t + 1.0 - f)

    val = math.sqrt((dl / (2.0 * sl)) ** 2 + (dc / sc) ** 2 + (dh / sh) ** 2)
    return round(val, 2)


def predict_shade_correction(req: ShadePredictionRequest) -> ShadePredictionResponse:
    """Kubelka-Munk inspired shade-correction advisor + dye-bath telemetry audit."""
    de76 = compute_delta_e_76(
        req.target_l, req.target_a, req.target_b,
        req.actual_l, req.actual_a, req.actual_b,
    )
    de_cmc = compute_delta_e_cmc(
        req.target_l, req.target_a, req.target_b,
        req.actual_l, req.actual_a, req.actual_b,
    )

    dl = req.actual_l - req.target_l  # > 0 means too light (needs more dye)
    da = req.actual_a - req.target_a  # > 0 too red, < 0 too green
    db = req.actual_b - req.target_b  # > 0 too yellow, < 0 too blue

    recs: list[CorrectiveAction] = []
    warnings: list[str] = []

    # Check dye-bath chemistry windows by dye class
    dye_lower = req.dye_class.lower()
    if "reactive" in dye_lower:
        if req.bath_ph < 10.5 or req.bath_ph > 11.2:
            warnings.append(
                f"Reactive dye-bath pH {req.bath_ph:.1f} outside optimal 10.5–11.2 window — fixation efficiency reduced."
            )
            recs.append(
                CorrectiveAction(
                    component="Soda Ash (Na2CO3) Buffer",
                    adjustment="+0.8 g/L" if req.bath_ph < 10.5 else "-0.6 g/L (neutralize acetic)",
                    reason=f"Restore reactive fixation pH from {req.bath_ph:.1f} to 10.8",
                )
            )
        if abs(req.bath_temp_c - 60.0) > 2.5:
            warnings.append(
                f"Bath temperature {req.bath_temp_c:.1f}°C drifted from 60°C reactive isotherm."
            )
    elif "disperse" in dye_lower:
        if req.bath_ph < 4.5 or req.bath_ph > 5.2:
            warnings.append(
                f"Disperse bath pH {req.bath_ph:.1f} outside 4.5–5.2 acidic window — risk of dye hydrolysis."
            )
            recs.append(
                CorrectiveAction(
                    component="Acetic Acid Buffer",
                    adjustment="+0.4 g/L",
                    reason="Stabilize polyester HTHP bath at pH 4.8",
                )
            )
        if req.bath_temp_c < 127.0:
            warnings.append(
                f"HTHP temperature {req.bath_temp_c:.1f}°C below 130°C target — incomplete polyester diffusion."
            )
    elif "acid" in dye_lower:
        if req.bath_ph < 5.0 or req.bath_ph > 5.8:
            warnings.append(
                f"Acid dye bath pH {req.bath_ph:.1f} outside 5.0–5.8 target for nylon."
            )
            recs.append(
                CorrectiveAction(
                    component="Ammonium Sulphate Donor",
                    adjustment="+0.5 g/L",
                    reason="Pull bath pH cleanly to 5.4 for level nylon uptake",
                )
            )

    if req.liquor_ratio > 8.5:
        warnings.append(
            f"Liquor ratio 1:{req.liquor_ratio:.1f} exceeds calibrated 1:7.5 lab-to-bulk baseline."
        )

    # Kubelka-Munk style proportional concentration delta
    if de_cmc > 0.85:
        if dl > 0.4:
            pct = round(min(0.45, dl * 0.085), 3)
            recs.append(
                CorrectiveAction(
                    component=f"Primary {req.dye_class} Depth Dye",
                    adjustment=f"+{pct}% owf ({round(req.batch_weight_kg * pct * 10, 1)} g)",
                    reason=f"Batch is lighter than standard (ΔL* = +{dl:.2f}); top-up recovers K/S depth",
                )
            )
        elif dl < -0.6:
            recs.append(
                CorrectiveAction(
                    component="Levelling & Mild Strip Aux",
                    adjustment="1.2 g/L @ 85°C for 15 min",
                    reason=f"Batch is darker than standard (ΔL* = {dl:.2f}); controlled partial strip avoids full re-dye",
                )
            )

        if abs(da) > 0.45:
            hue_dye = "Turquoise / Green Shading Dye" if da > 0 else "Crimson / Red Shading Dye"
            pct = round(min(0.18, abs(da) * 0.045), 3)
            recs.append(
                CorrectiveAction(
                    component=hue_dye,
                    adjustment=f"+{pct}% owf ({round(req.batch_weight_kg * pct * 10, 1)} g)",
                    reason=f"Correct red-green chromatic shift (Δa* = {da:+.2f})",
                )
            )

        if abs(db) > 0.45:
            hue_dye = "Blue / Violet Shading Dye" if db > 0 else "Golden Yellow Shading Dye"
            pct = round(min(0.18, abs(db) * 0.045), 3)
            recs.append(
                CorrectiveAction(
                    component=hue_dye,
                    adjustment=f"+{pct}% owf ({round(req.batch_weight_kg * pct * 10, 1)} g)",
                    reason=f"Correct yellow-blue chromatic shift (Δb* = {db:+.2f})",
                )
            )

    if de_cmc <= 0.85:
        status = "PASS"
        prob = round(min(99.2, 98.5 - de_cmc * 3.0), 1)
        post_de = de_cmc
        if not recs:
            recs.append(
                CorrectiveAction(
                    component="No chemical addition",
                    adjustment="Release to hydro-extractor",
                    reason=f"ΔE CMC(2:1) = {de_cmc:.2f} is comfortably inside 0.85 buyer tolerance",
                )
            )
    elif de_cmc <= 2.2:
        status = "CORRECTIVE_DOSE"
        prob = round(max(86.0, 95.8 - de_cmc * 3.8), 1)
        post_de = round(max(0.38, de_cmc * 0.31), 2)
    else:
        status = "REDYE_RISK"
        prob = round(max(52.0, 82.0 - (de_cmc - 2.0) * 10.0), 1)
        post_de = round(max(0.75, de_cmc * 0.42), 2)

    # Industry benchmark: avoiding 1 rework batch saves ~3,200 L water & ₹32–₹40/kg rework cost
    water_saved = int(round(3200 * (req.batch_weight_kg / 450.0)))
    cost_saved = int(round(req.batch_weight_kg * 35.5))

    return ShadePredictionResponse(
        delta_e_76=de76,
        delta_e_cmc=de_cmc,
        rft_status=status,
        rft_pass_probability=prob,
        predicted_post_correction_delta_e=post_de,
        water_saved_liters=water_saved,
        cost_saved_inr=cost_saved,
        dosing_recommendations=recs,
        process_warnings=warnings,
    )


def compute_4point_score(
    length_yd: float, width_in: float, defects: dict[str, int]
) -> tuple[float, str, str]:
    """ASTM D5430 4-Point Fabric Inspection grading."""
    weights = {
        "holes": 4,
        "slubs": 2,
        "oil_stains": 3,
        "barre": 4,
        "shade_drift": 4,
    }
    total_points = sum(int(defects.get(k, 0)) * w for k, w in weights.items())
    pts_per_100 = round((total_points * 3600.0) / (length_yd * width_in), 1)
    if pts_per_100 <= 24.0:
        return pts_per_100, "A - Pass", "Released"
    if pts_per_100 <= 30.0:
        return pts_per_100, "B - Review", "Hold for Review"
    return pts_per_100, "C - Reject", "Quarantined"


def compute_aql_pass_probability(
    dye_rft: float, fabric_4pt: float, inline_dhu: float
) -> float:
    """Predict AQL 2.5 buyer inspection first-time pass probability."""
    base = 0.35 * dye_rft + 0.30 * fabric_4pt + 0.35 * max(0.0, 100.0 - inline_dhu * 4.2)
    return round(min(99.5, max(55.0, base)), 1)


def compute_overview_kpis(conn: sqlite3.Connection) -> dict[str, Any]:
    batches = rows_to_dicts(conn.execute("SELECT * FROM dye_batches").fetchall())
    rolls = rows_to_dicts(conn.execute("SELECT * FROM fabric_rolls").fetchall())
    lines = rows_to_dicts(conn.execute("SELECT * FROM floor_lines").fetchall())
    orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders").fetchall())
    materials = rows_to_dicts(conn.execute("SELECT * FROM raw_materials").fetchall())
    approvals = rows_to_dicts(
        conn.execute("SELECT * FROM approvals WHERE status='pending'").fetchall()
    )

    dye_pass = sum(1 for b in batches if b["rft_status"] == "PASS")
    dye_rft_pct = round((dye_pass / len(batches)) * 100.0, 1) if batches else 95.0

    roll_pass = sum(1 for r in rolls if r["decision"] == "Released")
    vision_pass_pct = round((roll_pass / len(rolls)) * 100.0, 1) if rolls else 95.0

    avg_eff = round(sum(l["efficiency_pct"] for l in lines) / len(lines), 1) if lines else 85.0
    avg_dhu = round(sum(l["dhu_pct"] for l in lines) / len(lines), 2) if lines else 2.0
    floor_rft_pct = round(100.0 - avg_dhu, 1)

    plant_rft_pct = round(0.40 * dye_rft_pct + 0.25 * vision_pass_pct + 0.35 * floor_rft_pct, 1)

    overdue_styles = [o for o in orders if o["milestone_delay_days"] > 0]
    short_materials = [m for m in materials if m["days_of_cover"] < m["lead_time_days"]]
    dispatches_due_week = sum(1 for o in orders if 0 < o["days_to_dispatch"] <= 7)

    # Conservative monthly rework savings based on RFT lift above 70% baseline
    rft_lift_pts = max(0.0, plant_rft_pct - 70.0)
    rework_saved_inr = int(round(rft_lift_pts * 42500))
    water_saved_kl = round(rft_lift_pts * 4.8, 1)

    return {
        "plant_rft_pct": plant_rft_pct,
        "plant_rft_target": 95.0,
        "dye_rft_pct": dye_rft_pct,
        "vision_pass_pct": vision_pass_pct,
        "line_efficiency_pct": avg_eff,
        "avg_dhu_pct": avg_dhu,
        "rework_saved_inr": rework_saved_inr,
        "water_saved_kl": water_saved_kl,
        "dispatches_due_week": dispatches_due_week,
        "overdue_style_count": len(overdue_styles),
        "short_material_count": len(short_materials),
        "pending_approvals_count": len(approvals),
        "pending_approvals_inr": sum(a["amount_inr"] for a in approvals),
        "headline": (
            f"{plant_rft_pct}% Plant RFT · "
            f"{sum(1 for b in batches if b['rft_status'] != 'PASS')} dye lots need correction, "
            f"{len(overdue_styles)} styles behind TNA"
        ),
    }


def run_named_agent(agent_id: str, conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM ai_agents WHERE id=?", (agent_id,)).fetchone()
    if not row:
        raise ValueError(f"Unknown agent: {agent_id}")

    agent = dict(row)
    findings: list[str] = []

    if agent_id == "agent-shade":
        drifted = rows_to_dicts(
            conn.execute("SELECT * FROM dye_batches WHERE rft_status != 'PASS'").fetchall()
        )
        if drifted:
            for b in drifted:
                findings.append(
                    f"{b['id']} ({b['shade_name']}, ΔE {b['delta_e']:.2f}) on {b['machine']}: corrective dosing saves ~3,200 L water."
                )
            summary = f"Scanned all dye jets: {len(drifted)} batch(es) need corrective dosing before release."
        else:
            findings.append("All active dye batches are within ΔE ≤ 0.85 tolerance (100% Dye RFT).")
            summary = "100% Dye-House RFT confirmed across active jets."

    elif agent_id == "agent-vision":
        flagged = rows_to_dicts(
            conn.execute("SELECT * FROM fabric_rolls WHERE decision != 'Released'").fetchall()
        )
        if flagged:
            for r in flagged:
                findings.append(
                    f"Roll {r['roll_code']} ({r['fabric_name']}): {r['points_per_100_sqyd']} pts/100 sq.yd [{r['grade']}] — {r['decision']}."
                )
            summary = f"4-Point Vision scan flagged {len(flagged)} roll(s) blocked from cutting."
        else:
            findings.append("All inspected rolls scored ≤ 24 pts/100 sq.yd and are cleared for cutting.")
            summary = "All fabric rolls passed ASTM D5430 4-Point inspection."

    elif agent_id == "agent-dhu":
        weak = rows_to_dicts(
            conn.execute(
                "SELECT * FROM floor_lines WHERE efficiency_pct < target_pct - 4 OR dhu_pct > 2.5"
            ).fetchall()
        )
        for l in weak:
            findings.append(
                f"{l['name']} ({l['running_style']}): {l['efficiency_pct']}% eff vs {l['target_pct']}% target, DHU {l['dhu_pct']}%."
            )
        summary = f"Hourly floor audit found {len(weak)} line(s) needing rebalancing or calibration."

    elif agent_id == "agent-tna":
        late = rows_to_dicts(
            conn.execute("SELECT * FROM style_orders WHERE milestone_delay_days > 0").fetchall()
        )
        short = rows_to_dicts(
            conn.execute("SELECT * FROM raw_materials WHERE days_of_cover < lead_time_days").fetchall()
        )
        for o in late:
            findings.append(
                f"{o['style_code']} ({o['buyer']}): {o['next_milestone']} is {o['milestone_delay_days']}d late."
            )
        for m in short:
            findings.append(
                f"Material shortage: {m['name']} has {m['days_of_cover']}d cover vs {m['lead_time_days']}d lead time (impacts {m['impacted_styles']})."
            )
        summary = f"TNA scan: {len(late)} overdue style(s) and {len(short)} tight material(s) flagged."

    elif agent_id == "agent-costing":
        pending_bom = rows_to_dicts(
            conn.execute("SELECT * FROM trims_bom WHERE lot_match_status != 'Verified' AND lot_match_status != 'Shade Matched' AND lot_match_status != 'Adhesion RFT Passed'").fetchall()
        )
        for b in pending_bom:
            findings.append(
                f"{b['style_code']} · {b['trim_name']}: {b['lot_match_status']} ({b['preferred_vendor']})."
            )
        if not findings:
            findings.append("All active style BOMs verified for 3% wastage and DTM shade compatibility.")
        summary = f"Audited trims BOMs: {len(pending_bom)} item(s) awaiting shade/compatibility lock."

    else:  # agent-aql
        orders = rows_to_dicts(conn.execute("SELECT * FROM style_orders WHERE aql_status != 'Passed'").fetchall())
        for o in orders[:4]:
            prob = compute_aql_pass_probability(o["dye_rft_score"], o["fabric_4pt_score"], o["inline_dhu"])
            findings.append(
                f"{o['style_code']} ({o['buyer']}): Predicted AQL 2.5 pass = {prob}% (Status: {o['aql_status']})."
            )
        summary = f"Evaluated {len(orders)} open orders for AQL 2.5 readiness."

    conn.execute(
        "UPDATE ai_agents SET last_run_at='Just now', last_summary=? WHERE id=?",
        (summary, agent_id),
    )
    log_pulse(conn, f"{agent['name']}: {summary}", actor="AI Agent", severity="info")
    conn.commit()

    return {
        "agent_id": agent_id,
        "agent_name": agent["name"],
        "summary": summary,
        "findings": findings,
        "ran_at": "Just now",
    }


def answer_copilot(question: str, conn: sqlite3.Connection) -> dict[str, Any]:
    """Tool-grounded factory RFT copilot with optional OpenAI synthesis."""
    kpis = compute_overview_kpis(conn)
    drifted_batches = rows_to_dicts(
        conn.execute("SELECT id, style_code, shade_name, delta_e, bath_ph, machine FROM dye_batches WHERE rft_status != 'PASS'").fetchall()
    )
    flagged_rolls = rows_to_dicts(
        conn.execute("SELECT roll_code, style_code, fabric_name, points_per_100_sqyd, decision FROM fabric_rolls WHERE decision != 'Released'").fetchall()
    )
    weak_lines = rows_to_dicts(
        conn.execute("SELECT name, efficiency_pct, target_pct, dhu_pct, running_style FROM floor_lines WHERE status != 'Running' OR dhu_pct > 2.5").fetchall()
    )
    late_orders = rows_to_dicts(
        conn.execute("SELECT style_code, buyer, next_milestone, milestone_delay_days, days_to_dispatch FROM style_orders WHERE milestone_delay_days > 0").fetchall()
    )
    top_defects = rows_to_dicts(
        conn.execute("SELECT defect_type, count, ai_root_cause FROM defect_pareto ORDER BY count DESC LIMIT 3").fetchall()
    )

    tools_used = [
        "get_rft_overview",
        "list_drifted_dye_batches",
        "list_quarantined_rolls",
        "inspect_floor_dhu_pareto",
        "check_tna_risks",
    ]
    snapshot = {
        "plant_rft_pct": kpis["plant_rft_pct"],
        "dye_rft_pct": kpis["dye_rft_pct"],
        "avg_dhu_pct": kpis["avg_dhu_pct"],
        "drifted_dye_batches": len(drifted_batches),
        "flagged_rolls": len(flagged_rolls),
        "overdue_styles": len(late_orders),
    }

    # Try live OpenAI API if configured and reachable (short timeout so UI stays snappy)
    api_key = os.environ.get("OPENAI_API_KEY")
    api_base = os.environ.get("OPENAI_API_BASE", "https://api.openai.com/v1").rstrip("/")
    if api_key:
        try:
            context_blob = json.dumps(
                {
                    "kpis": kpis,
                    "drifted_batches": drifted_batches,
                    "flagged_rolls": flagged_rolls,
                    "weak_lines": weak_lines,
                    "late_orders": late_orders,
                    "top_defects": top_defects,
                },
                indent=2,
            )
            resp = httpx.post(
                f"{api_base}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": "gpt-4.1-mini",
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "You are TexRFT AI, an expert Textile & Garment Right-First-Time (RFT) manufacturing copilot "
                                "for an Indian textile mill (Surat, GJ). Answer concisely in 2-4 grounded paragraphs or crisp action steps "
                                "using ONLY the live telemetry provided. Mention specific batch IDs, roll codes, ΔE values, DHU %, and rupee/water savings."
                            ),
                        },
                        {
                            "role": "user",
                            "content": f"Live factory telemetry:\n{context_blob}\n\nQuestion: {question}",
                        },
                    ],
                    "temperature": 0.2,
                    "max_tokens": 420,
                },
                timeout=8.0,
            )
            if resp.status_code == 200:
                text = resp.json()["choices"][0]["message"]["content"].strip()
                return {
                    "answer": text,
                    "tools_used": tools_used,
                    "metrics_snapshot": snapshot,
                    "source": "llm_grounded",
                }
        except Exception:
            pass

    # Deterministic, deeply grounded RFT engine fallback
    q = question.lower()
    parts: list[str] = []

    if any(w in q for w in ("dye", "shade", "delta", "color", "colour", "water", "recipe")):
        if drifted_batches:
            b_txt = "; ".join(
                f"{b['id']} ({b['shade_name']} on {b['machine']}, ΔE {b['delta_e']}, pH {b['bath_ph']})"
                for b in drifted_batches
            )
            parts.append(
                f"Dye-House RFT is currently {kpis['dye_rft_pct']}%. Immediate corrective dosing is recommended for {len(drifted_batches)} batch(es): {b_txt}."
            )
            parts.append(
                "Applying the Kubelka-Munk corrective dose before unloading avoids a full re-dye loop (~3,200 L water and ~₹18,400 saved per batch) and brings predicted ΔE below the 0.85 buyer tolerance."
            )
        else:
            parts.append(
                f"Dye-House RFT is at {kpis['dye_rft_pct']}% with zero batches outside ΔE 0.85 tolerance."
            )
    elif any(w in q for w in ("fabric", "roll", "vision", "4-point", "4 point", "cut", "shrink")):
        if flagged_rolls:
            r_txt = "; ".join(
                f"{r['roll_code']} ({r['fabric_name']} for {r['style_code']}, {r['points_per_100_sqyd']} pts/100 sq.yd, {r['decision']})"
                for r in flagged_rolls
            )
            parts.append(
                f"4-Point Vision AI currently has {len(flagged_rolls)} fabric roll(s) blocked from cutting: {r_txt}."
            )
            parts.append(
                "Quarantining defective rolls pre-cut prevents downstream measurement and stain rejections on the stitching floor."
            )
        else:
            parts.append("All inspected fabric rolls have passed ASTM D5430 (≤ 24 pts/100 sq.yd) and are released.")
    elif any(w in q for w in ("line", "floor", "dhu", "reject", "defect", "stitch", "tape", "seam")):
        l_txt = "; ".join(
            f"{l['name']} ({l['efficiency_pct']}% eff, {l['dhu_pct']}% DHU on {l['running_style']})"
            for l in weak_lines
        )
        d_txt = "; ".join(
            f"{d['defect_type']} ({d['count']} pcs — {d['ai_root_cause']})"
            for d in top_defects[:2]
        )
        parts.append(
            f"Shop-floor efficiency averages {kpis['line_efficiency_pct']}% with {kpis['avg_dhu_pct']}% DHU. Priority lines: {l_txt or 'All lines on target'}."
        )
        parts.append(f"Top Pareto root causes: {d_txt}.")
    else:
        parts.append(
            f"Current Plant RFT is {kpis['plant_rft_pct']}% (Target 95.0%), saving an estimated ₹{kpis['rework_saved_inr']:,}/mo and {kpis['water_saved_kl']} KL of water versus a 70% baseline."
        )
        parts.append(
            f"Immediate RFT priorities: (1) Dye-House has {len(drifted_batches)} batch(es) needing corrective dosing; "
            f"(2) 4-Point Vision AI has {len(flagged_rolls)} roll(s) on hold/quarantine; "
            f"(3) {len(weak_lines)} floor line(s) are below efficiency/DHU target; "
            f"(4) {len(late_orders)} style order(s) have overdue TNA milestones that risk rushed sewing."
        )
        if top_defects:
            parts.append(
                f"Biggest single quality lever right now: fix '{top_defects[0]['defect_type']}' ({top_defects[0]['count']} rejects) — {top_defects[0]['ai_root_cause']}."
            )

    return {
        "answer": "\n\n".join(parts),
        "tools_used": tools_used,
        "metrics_snapshot": snapshot,
        "source": "deterministic_rft_engine",
    }
