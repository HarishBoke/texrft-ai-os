from __future__ import annotations

import hashlib
import csv
import io
import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi import File, Form, UploadFile
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from backend.auth import (
    ROLE_PERMISSIONS,
    create_access_token,
    hash_api_key,
    hash_password,
    require_permission,
    require_roles,
    verify_password,
)
from backend.db import get_conn, record_audit
from backend.mailer import active_email_provider, send_transactional_email

router = APIRouter(tags=["Pilot Onboarding & Security"])

DEFAULT_DEMO_MCP_KEY = "texrft_live_demo_rft_key_2026"
VALID_ROLES = set(ROLE_PERMISSIONS.keys())


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_runtime_security_config(conn) -> dict[str, Any]:
    env_demo = os.environ.get("TEXRFT_DEMO_MODE", "true").strip().lower() != "false"
    cfg: dict[str, Any] = {
        "demo_mode": env_demo,
        "mcp_demo_key_enabled": env_demo,
        "plant_name": os.environ.get("TEXRFT_PLANT_NAME", "Tapti Precision Textiles & Garments"),
        "plant_location": os.environ.get("TEXRFT_PLANT_LOCATION", "Surat, GJ"),
        "plant_shift": os.environ.get("TEXRFT_PLANT_SHIFT", "Shift A · Live Telemetry"),
    }
    row = conn.execute(
        "SELECT value_json FROM platform_settings WHERE key='runtime_security'"
    ).fetchone()
    if row:
        try:
            saved = json.loads(row["value_json"])
            cfg.update(saved)
        except Exception:
            pass
    if os.environ.get("TEXRFT_DEMO_MODE", "").strip().lower() == "false":
        cfg["demo_mode"] = False
    return cfg


def _public_base_url(request: Request) -> str:
    explicit = os.environ.get("TEXRFT_PUBLIC_URL", "").strip().rstrip("/")
    if explicit:
        return explicit
    return str(request.base_url).rstrip("/")


class SecurityUpdateRequest(BaseModel):
    demo_mode: Optional[bool] = None
    mcp_demo_key_enabled: Optional[bool] = None
    plant_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    plant_location: Optional[str] = Field(default=None, min_length=2, max_length=80)
    plant_shift: Optional[str] = Field(default=None, min_length=2, max_length=80)


class InviteUserRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    name: str = Field(..., min_length=2, max_length=80)
    role: str = Field(default="floor_supervisor")


class AcceptInviteRequest(BaseModel):
    token: str = Field(..., min_length=12)
    password: str = Field(..., min_length=8, max_length=128)
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=12)
    new_password: str = Field(..., min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=4)
    new_password: str = Field(..., min_length=8, max_length=128)


@router.get("/api/v1/system/config")
def get_system_config() -> dict[str, Any]:
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
        return {
            "demo_mode": bool(cfg["demo_mode"]),
            "mcp_demo_key_enabled": bool(cfg["mcp_demo_key_enabled"]),
            "email_provider": active_email_provider(),
            "plant": {
                "name": cfg["plant_name"],
                "location": cfg["plant_location"],
                "shift": cfg["plant_shift"],
            },
        }
    finally:
        conn.close()


@router.put("/api/v1/system/security")
def update_system_security(
    body: SecurityUpdateRequest,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
        if body.demo_mode is not None:
            cfg["demo_mode"] = bool(body.demo_mode)
        if body.mcp_demo_key_enabled is not None:
            cfg["mcp_demo_key_enabled"] = bool(body.mcp_demo_key_enabled)
        if body.plant_name is not None:
            cfg["plant_name"] = body.plant_name.strip()
        if body.plant_location is not None:
            cfg["plant_location"] = body.plant_location.strip()
        if body.plant_shift is not None:
            cfg["plant_shift"] = body.plant_shift.strip()

        now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        conn.execute(
            """
            INSERT INTO platform_settings (key, value_json, updated_at)
            VALUES ('runtime_security', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
            """,
            (json.dumps(cfg), now),
        )

        demo_hash = hash_api_key(DEFAULT_DEMO_MCP_KEY)
        revoked_flag = 0 if cfg["mcp_demo_key_enabled"] else 1
        conn.execute(
            "UPDATE api_keys SET revoked=? WHERE key_hash=?",
            (revoked_flag, demo_hash),
        )

        record_audit(
            conn,
            user,
            "system.security.update",
            "runtime_security",
            "global",
            f"demo_mode={cfg['demo_mode']}, mcp_demo_key_enabled={cfg['mcp_demo_key_enabled']}, plant={cfg['plant_name']}",
        )
        conn.commit()
        return {"status": "updated", "config": cfg}
    finally:
        conn.close()


@router.get("/api/v1/auth/invites")
def list_invites(user: dict[str, Any] = Depends(require_roles("owner"))) -> dict[str, Any]:
    conn = get_conn()
    try:
        rows = conn.execute(
            """
            SELECT email, full_name, role, purpose, invited_by, expires_at, used_at, created_at
            FROM user_tokens
            WHERE purpose='invite'
            ORDER BY created_at DESC
            LIMIT 30
            """
        ).fetchall()
        return {"invites": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.post("/api/v1/auth/invite")
def invite_team_member(
    body: InviteUserRequest,
    request: Request,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    email = body.email.strip().lower()
    role = body.role.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role '{role}'. Allowed: {sorted(VALID_ROLES)}")

    raw_token = f"inv_{secrets.token_urlsafe(24)}"
    token_hash = _hash_token(raw_token)
    now_dt = datetime.now(timezone.utc)
    expires_at = (now_dt + timedelta(hours=48)).isoformat()
    created_at = now_dt.strftime("%Y-%m-%d %H:%M UTC")
    invite_url = f"{_public_base_url(request)}/?invite={raw_token}"

    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO user_tokens (token_hash, email, full_name, role, purpose, invited_by, expires_at, used_at, created_at)
            VALUES (?, ?, ?, ?, 'invite', ?, ?, '', ?)
            """,
            (token_hash, email, body.name.strip(), role, user["email"], expires_at, created_at),
        )
        record_audit(
            conn,
            user,
            "auth.invite.create",
            "user_invite",
            email,
            f"Invited {body.name.strip()} ({role})",
        )
        conn.commit()
    finally:
        conn.close()

    delivery = send_transactional_email(
        to_email=email,
        to_name=body.name.strip(),
        subject="You're invited to TexRFT AI Mill OS",
        text_body=(
            f"Hello {body.name.strip()},\n\n"
            f"{user['name']} invited you to join TexRFT AI as {role}.\n"
            f"Set your password and activate your account (valid 48h):\n{invite_url}\n"
        ),
        html_body=(
            f"<p>Hello <strong>{body.name.strip()}</strong>,</p>"
            f"<p>{user['name']} invited you to join <strong>TexRFT AI</strong> with role <code>{role}</code>.</p>"
            f"<p><a href=\"{invite_url}\">Activate your account &amp; set password</a> (expires in 48 hours).</p>"
        ),
    )
    return {
        "status": "invited",
        "email": email,
        "role": role,
        "expires_at": expires_at,
        "invite_url": invite_url,
        "invite_token": raw_token,
        "email_delivery": delivery,
    }


@router.post("/api/v1/auth/accept-invite")
def accept_invite(body: AcceptInviteRequest) -> dict[str, Any]:
    token_hash = _hash_token(body.token.strip())
    now_dt = datetime.now(timezone.utc)
    now_str = now_dt.strftime("%Y-%m-%d %H:%M UTC")

    conn = get_conn()
    try:
        tok = conn.execute(
            "SELECT * FROM user_tokens WHERE token_hash=? AND purpose='invite'",
            (token_hash,),
        ).fetchone()
        if not tok:
            raise HTTPException(status_code=400, detail="Invalid invite token.")
        tok_d = dict(tok)
        if tok_d["used_at"]:
            raise HTTPException(status_code=400, detail="This invite link has already been used.")
        if datetime.fromisoformat(tok_d["expires_at"]) < now_dt:
            raise HTTPException(status_code=400, detail="This invite link has expired. Ask the Mill Owner to re-invite you.")

        email = tok_d["email"]
        full_name = (body.name or tok_d["full_name"] or email.split("@")[0]).strip()
        role = tok_d["role"]
        pw_hash = hash_password(body.password)

        existing = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if existing:
            user_id = existing["id"]
            conn.execute(
                "UPDATE users SET name=?, role=?, password_hash=?, active=1 WHERE email=?",
                (full_name, role, pw_hash, email),
            )
        else:
            user_id = f"usr-{uuid.uuid4().hex[:10]}"
            conn.execute(
                "INSERT INTO users (id, email, name, role, password_hash, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
                (user_id, email, full_name, role, pw_hash, now_str),
            )

        org_row = conn.execute(
            "SELECT org_id, account_type FROM user_org_map WHERE user_email=?",
            (tok_d["invited_by"],),
        ).fetchone()
        if org_row:
            conn.execute(
                """
                INSERT INTO user_org_map (user_email, org_id, account_type, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_email) DO UPDATE SET org_id=excluded.org_id
                """,
                (email, org_row["org_id"], org_row["account_type"], now_str),
            )

        conn.execute(
            "UPDATE user_tokens SET used_at=? WHERE token_hash=?",
            (now_str, token_hash),
        )
        record_audit(
            conn,
            {"email": email, "role": role},
            "auth.invite.accept",
            "user",
            user_id,
            f"Activated account via invite from {tok_d['invited_by']}",
        )
        conn.commit()

        user_obj = {"id": user_id, "email": email, "name": full_name, "role": role}
        return {
            "access_token": create_access_token(user_obj),
            "token_type": "bearer",
            "user": user_obj,
        }
    finally:
        conn.close()


@router.post("/api/v1/auth/forgot-password")
def forgot_password(body: ForgotPasswordRequest, request: Request) -> dict[str, Any]:
    email = body.email.strip().lower()
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE email=? AND active=1", (email,)).fetchone()
        if not row:
            return {
                "status": "ok",
                "message": "If an active account exists for that email, a password reset link has been sent.",
            }
        u = dict(row)
        raw_token = f"rst_{secrets.token_urlsafe(24)}"
        token_hash = _hash_token(raw_token)
        now_dt = datetime.now(timezone.utc)
        expires_at = (now_dt + timedelta(hours=1)).isoformat()
        created_at = now_dt.strftime("%Y-%m-%d %H:%M UTC")
        reset_url = f"{_public_base_url(request)}/?reset={raw_token}"

        conn.execute(
            """
            INSERT INTO user_tokens (token_hash, email, full_name, role, purpose, invited_by, expires_at, used_at, created_at)
            VALUES (?, ?, ?, ?, 'reset', 'self', ?, '', ?)
            """,
            (token_hash, email, u["name"], u["role"], expires_at, created_at),
        )
        record_audit(
            conn,
            {"email": email, "role": u["role"]},
            "auth.password.forgot",
            "user",
            u["id"],
            "Requested password reset token",
        )
        conn.commit()

        delivery = send_transactional_email(
            to_email=email,
            to_name=u["name"],
            subject="Reset your TexRFT AI password",
            text_body=(
                f"Hello {u['name']},\n\n"
                f"Use this link to reset your TexRFT AI password (valid 1 hour):\n{reset_url}\n"
            ),
            html_body=(
                f"<p>Hello <strong>{u['name']}</strong>,</p>"
                f"<p><a href=\"{reset_url}\">Reset your TexRFT AI password</a> (expires in 1 hour).</p>"
            ),
        )
        resp: dict[str, Any] = {
            "status": "ok",
            "message": "If an active account exists for that email, a password reset link has been sent.",
            "email_provider": delivery["provider"],
        }
        cfg = get_runtime_security_config(conn)
        if not delivery.get("delivered") and cfg["demo_mode"]:
            resp["dev_reset_token"] = raw_token
        return resp
    finally:
        conn.close()


@router.post("/api/v1/auth/reset-password")
def reset_password(body: ResetPasswordRequest) -> dict[str, Any]:
    token_hash = _hash_token(body.token.strip())
    now_dt = datetime.now(timezone.utc)
    now_str = now_dt.strftime("%Y-%m-%d %H:%M UTC")

    conn = get_conn()
    try:
        tok = conn.execute(
            "SELECT * FROM user_tokens WHERE token_hash=? AND purpose='reset'",
            (token_hash,),
        ).fetchone()
        if not tok:
            raise HTTPException(status_code=400, detail="Invalid password reset token.")
        tok_d = dict(tok)
        if tok_d["used_at"]:
            raise HTTPException(status_code=400, detail="This reset link has already been used.")
        if datetime.fromisoformat(tok_d["expires_at"]) < now_dt:
            raise HTTPException(status_code=400, detail="Reset link expired. Please request a new one.")

        conn.execute(
            "UPDATE users SET password_hash=? WHERE email=?",
            (hash_password(body.new_password), tok_d["email"]),
        )
        conn.execute(
            "UPDATE user_tokens SET used_at=? WHERE token_hash=?",
            (now_str, token_hash),
        )
        record_audit(
            conn,
            {"email": tok_d["email"], "role": tok_d["role"]},
            "auth.password.reset",
            "user",
            tok_d["email"],
            "Password reset completed via single-use token",
        )
        conn.commit()
        return {"status": "ok", "message": "Password updated. You can now sign in with your new password."}
    finally:
        conn.close()


@router.post("/api/v1/auth/change-password")
def change_password(
    body: ChangePasswordRequest,
    user: dict[str, Any] = require_permission("copilot:ask"),
) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE email=?", (user["email"],)).fetchone()
        if not row or not verify_password(body.current_password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        conn.execute(
            "UPDATE users SET password_hash=? WHERE email=?",
            (hash_password(body.new_password), user["email"]),
        )
        record_audit(
            conn,
            user,
            "auth.password.change",
            "user",
            user["id"],
            "User changed own password",
        )
        conn.commit()
        return {"status": "ok", "message": "Password changed successfully."}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Step 2: Mill Master Data Onboarding, CSV Bulk Import & Safe Demo Data Reset
# ---------------------------------------------------------------------------
CSV_TEMPLATES: dict[str, tuple[list[str], list[str]]] = {
    "style_orders": (
        [
            "style_code",
            "style_name",
            "buyer",
            "buyer_city",
            "season",
            "order_qty",
            "ex_factory_date",
            "days_to_dispatch",
            "order_value_inr",
        ],
        [
            "KN-41",
            "KN-41 Organic Crew Tee",
            "Nordic Basics",
            "Bengaluru",
            "SS26",
            "5000",
            "18 Feb",
            "24",
            "1850000",
        ],
    ),
    "raw_materials": (
        [
            "name",
            "category",
            "unit",
            "free_stock",
            "allocated_stock",
            "days_of_cover",
            "lead_time_days",
            "impacted_styles",
            "supplier",
        ],
        [
            "30s Combed Cotton Single Jersey 180 GSM",
            "Fabric",
            "kg",
            "1400",
            "2600",
            "6.5",
            "12",
            "KN-41",
            "Tiruppur Knit Mills",
        ],
    ),
    "floor_lines": (
        [
            "name",
            "kind",
            "supervisor",
            "operators",
            "running_style",
            "efficiency_pct",
            "target_pct",
            "dhu_pct",
        ],
        [
            "Stitch Line 4 — Knits",
            "Stitch",
            "Suresh Yadav",
            "26",
            "KN-41",
            "78.5",
            "75.0",
            "1.8",
        ],
    ),
}


class ResetDemoRequest(BaseModel):
    confirmation: str = Field(..., min_length=4)


@router.get("/api/v1/onboarding/template/{entity}.csv", response_class=PlainTextResponse)
def download_onboarding_template(entity: str) -> PlainTextResponse:
    if entity not in CSV_TEMPLATES:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown template '{entity}'. Valid: {sorted(CSV_TEMPLATES.keys())}",
        )
    headers, sample = CSV_TEMPLATES[entity]
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerow(sample)
    return PlainTextResponse(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="texrft_{entity}_template.csv"'},
    )


def _default_milestones_json() -> str:
    return json.dumps(
        [
            {"name": "PO", "status": "done"},
            {"name": "Fabric", "status": "active"},
            {"name": "Lab Dip RFT", "status": "pending"},
            {"name": "Cutting", "status": "pending"},
            {"name": "Stitching", "status": "pending"},
            {"name": "Finishing", "status": "pending"},
            {"name": "QC", "status": "pending"},
            {"name": "Packing", "status": "pending"},
            {"name": "Dispatch", "status": "pending"},
        ]
    )


@router.post("/api/v1/onboarding/import/{entity}")
async def import_master_csv(
    entity: str,
    file: Optional[UploadFile] = File(default=None),
    csv_text: Optional[str] = Form(default=None),
    replace_existing: bool = Form(default=False),
    user: dict[str, Any] = Depends(require_roles("owner", "merchandiser")),
) -> dict[str, Any]:
    if entity not in CSV_TEMPLATES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported import entity '{entity}'. Valid: {sorted(CSV_TEMPLATES.keys())}",
        )
    raw_text = ""
    if file is not None:
        raw_bytes = await file.read()
        raw_text = raw_bytes.decode("utf-8-sig", errors="replace")
    elif csv_text:
        raw_text = csv_text
    else:
        raise HTTPException(status_code=400, detail="Provide a .csv file or csv_text form field.")

    reader = csv.DictReader(io.StringIO(raw_text.strip()))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file has no header row.")

    conn = get_conn()
    imported = 0
    skipped = 0
    errors: list[str] = []
    try:
        if replace_existing:
            if user["role"] != "owner":
                raise HTTPException(status_code=403, detail="Only Plant Owner can replace existing master data.")
            conn.execute(f"DELETE FROM {entity}")

        for idx, row in enumerate(reader, start=2):
            clean = {str(k).strip().lower(): (v or "").strip() for k, v in row.items() if k is not None}
            try:
                if entity == "style_orders":
                    code = clean.get("style_code", "")
                    name = clean.get("style_name", "")
                    buyer = clean.get("buyer", "")
                    if not code or not name or not buyer:
                        raise ValueError("style_code, style_name, and buyer are required")
                    qty = max(1, int(float(clean.get("order_qty") or 1000)))
                    days = int(float(clean.get("days_to_dispatch") or 21))
                    val = int(float(clean.get("order_value_inr") or qty * 350))
                    pcs_per_ctn = 50
                    ctns = max(1, (qty + pcs_per_ctn - 1) // pcs_per_ctn)
                    oid = f"ord-{code.lower().replace(' ', '-')}-{uuid.uuid4().hex[:6]}"
                    conn.execute(
                        """
                        INSERT INTO style_orders (
                            id, style_code, style_name, buyer, buyer_city, season,
                            order_qty, cut_qty, stitched_qty, finished_qty, packed_qty,
                            cartons_packed, cartons_total, pcs_per_carton, ex_factory_date,
                            days_to_dispatch, next_milestone, milestone_delay_days, slack_days,
                            dye_rft_score, fabric_4pt_score, inline_dhu, aql_status,
                            lr_eway, order_value_inr, milestones_json
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, 'Fabric', 0, 2, 95.0, 14.0, 1.5, 'Pending', 'Pending', ?, ?)
                        """,
                        (
                            oid,
                            code,
                            name,
                            buyer,
                            clean.get("buyer_city") or "India",
                            clean.get("season") or "SS26",
                            qty,
                            ctns,
                            pcs_per_ctn,
                            clean.get("ex_factory_date") or "TBD",
                            days,
                            val,
                            _default_milestones_json(),
                        ),
                    )
                elif entity == "raw_materials":
                    name = clean.get("name", "")
                    if not name:
                        raise ValueError("name is required")
                    cover = float(clean.get("days_of_cover") or 10)
                    lt = int(float(clean.get("lead_time_days") or 10))
                    risk = "Critical" if cover < lt * 0.5 else ("High" if cover < lt else "Low")
                    mid = f"mat-{uuid.uuid4().hex[:8]}"
                    conn.execute(
                        """
                        INSERT INTO raw_materials (
                            id, name, category, unit, free_stock, allocated_stock,
                            days_of_cover, lead_time_days, impacted_styles, supplier, rush_rework_risk
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            mid,
                            name,
                            clean.get("category") or "Fabric",
                            clean.get("unit") or "m",
                            float(clean.get("free_stock") or 0),
                            float(clean.get("allocated_stock") or 0),
                            cover,
                            lt,
                            clean.get("impacted_styles") or "—",
                            clean.get("supplier") or "Mill Supplier",
                            risk,
                        ),
                    )
                elif entity == "floor_lines":
                    name = clean.get("name", "")
                    if not name:
                        raise ValueError("name is required")
                    eff = float(clean.get("efficiency_pct") or 75.0)
                    tgt = float(clean.get("target_pct") or 75.0)
                    dhu = float(clean.get("dhu_pct") or 1.8)
                    status = "On Target" if eff >= tgt and dhu <= 2.5 else "Watch"
                    lid = f"line-{uuid.uuid4().hex[:8]}"
                    conn.execute(
                        """
                        INSERT INTO floor_lines (
                            id, name, kind, supervisor, operators, running_style,
                            efficiency_pct, target_pct, dhu_pct, pieces_today, status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                        """,
                        (
                            lid,
                            name,
                            clean.get("kind") or "Stitch",
                            clean.get("supervisor") or "Shift Supervisor",
                            int(float(clean.get("operators") or 20)),
                            clean.get("running_style") or "—",
                            eff,
                            tgt,
                            dhu,
                            status,
                        ),
                    )
                imported += 1
            except Exception as exc:
                skipped += 1
                errors.append(f"Row {idx}: {exc}")

        record_audit(
            conn,
            user,
            "onboarding.csv.import",
            entity,
            f"rows:{imported}",
            f"Imported {imported} row(s) into {entity} (skipped={skipped}, replace={replace_existing})",
        )
        conn.commit()
        return {
            "status": "ok",
            "entity": entity,
            "imported": imported,
            "skipped": skipped,
            "replace_existing": replace_existing,
            "errors": errors[:10],
        }
    finally:
        conn.close()


@router.post("/api/v1/onboarding/reset-demo-data")
def reset_demo_data(
    body: ResetDemoRequest,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    if body.confirmation.strip() != "CLEAR_DEMO_DATA":
        raise HTTPException(
            status_code=400,
            detail="Confirmation mismatch. Type exact string 'CLEAR_DEMO_DATA' to clear sample mill records.",
        )
    conn = get_conn()
    cleared: dict[str, int] = {}
    try:
        for tbl in (
            "style_orders",
            "raw_materials",
            "dye_batches",
            "fabric_rolls",
            "floor_lines",
            "approvals",
            "factory_pulse",
        ):
            cnt = conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
            conn.execute(f"DELETE FROM {tbl}")
            cleared[tbl] = int(cnt)
        record_audit(
            conn,
            user,
            "onboarding.demo.reset",
            "database",
            "operational_tables",
            f"Cleared demo operational tables: {cleared}",
        )
        conn.commit()
        return {
            "status": "ok",
            "message": "Demo operational data cleared. Users, API keys, plant settings, and audit logs were preserved.",
            "cleared": cleared,
        }
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Step 3: Plug-and-Play Mill IT Edge Setup Installers & Day-1 Handover Kit
# ---------------------------------------------------------------------------
@router.get("/api/v1/onboarding/edge-installer.sh", response_class=PlainTextResponse)
def download_linux_edge_installer(request: Request) -> PlainTextResponse:
    base_url = _public_base_url(request)
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
    finally:
        conn.close()
    script = f"""#!/usr/bin/env bash
# TexRFT AI — Plug-and-Play Mill Edge Gateway Installer (Linux / Raspberry Pi)
# Plant: {cfg['plant_name']} ({cfg['plant_location']})
set -euo pipefail

TEXRFT_URL="${{TEXRFT_URL:-{base_url}}}"
TEXRFT_API_KEY="${{TEXRFT_API_KEY:-REPLACE_WITH_OWNER_SCOPED_API_KEY}}"
QTX_WATCH_DIR="${{QTX_WATCH_DIR:-$HOME/datacolor_qtx_exports}}"
INSTALL_DIR="${{INSTALL_DIR:-$HOME/texrft-edge}}"

echo "==> Setting up TexRFT AI Edge Gateway in $INSTALL_DIR"
mkdir -p "$INSTALL_DIR" "$QTX_WATCH_DIR"
cat > "$INSTALL_DIR/.env.edge" <<EOF
TEXRFT_API_URL=$TEXRFT_URL
TEXRFT_API_KEY=$TEXRFT_API_KEY
QTX_WATCH_DIR=$QTX_WATCH_DIR
MQTT_BROKER_HOST=127.0.0.1
MQTT_BROKER_PORT=1883
TALLY_XML_URL=http://127.0.0.1:9000
EOF

echo "==> Verifying connectivity to $TEXRFT_URL/health"
curl -fsS "$TEXRFT_URL/health" && echo ""
echo "==> Edge config written to $INSTALL_DIR/.env.edge"
echo "Next steps:"
echo "  1. Replace TEXRFT_API_KEY in $INSTALL_DIR/.env.edge with a scoped key from /governance"
echo "  2. Run: python3 edge_agents/datacolor_qtx_watcher.py --dir \"$QTX_WATCH_DIR\" --url \"$TEXRFT_URL\""
echo "  3. Run: python3 data_engineering/mqtt_stream_worker.py"
"""
    return PlainTextResponse(
        content=script,
        media_type="text/x-shellscript",
        headers={"Content-Disposition": 'attachment; filename="texrft-edge-setup.sh"'},
    )


@router.get("/api/v1/onboarding/edge-installer.ps1", response_class=PlainTextResponse)
def download_windows_edge_installer(request: Request) -> PlainTextResponse:
    base_url = _public_base_url(request)
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
    finally:
        conn.close()
    script = f"""# TexRFT AI — Windows Mill PC Edge Setup (Datacolor .QTX + TallyPrime XML)
# Plant: {cfg['plant_name']} ({cfg['plant_location']})
$ErrorActionPreference = "Stop"

$InstallDir = "C:\\TexRFT-Edge"
$QtxDir = "C:\\Datacolor\\QTX_Exports"
$TexrftUrl = "{base_url}"

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $QtxDir | Out-Null

@"
TEXRFT_API_URL=$TexrftUrl
TEXRFT_API_KEY=REPLACE_WITH_OWNER_SCOPED_API_KEY
QTX_WATCH_DIR=$QtxDir
TALLY_XML_URL=http://127.0.0.1:9000
"@ | Set-Content -Path "$InstallDir\\.env.edge" -Encoding UTF8

Write-Host "Checking live TexRFT AI server at $TexrftUrl/health ..."
$health = Invoke-RestMethod -Uri "$TexrftUrl/health" -Method Get
Write-Host "Connected! Service: $($health.service) | DB: $($health.database)"
Write-Host "Config saved to $InstallDir\\.env.edge"
Write-Host "Next: Paste your scoped API key from /governance into .env.edge and start datacolor_qtx_watcher.py."
"""
    return PlainTextResponse(
        content=script,
        media_type="text/plain",
        headers={"Content-Disposition": 'attachment; filename="texrft-edge-setup.ps1"'},
    )


@router.get("/api/v1/onboarding/handover-checklist.md", response_class=PlainTextResponse)
def download_handover_checklist(request: Request) -> PlainTextResponse:
    base_url = _public_base_url(request)
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
    finally:
        conn.close()
    doc = f"""# TexRFT AI — Day-1 Mill Pilot Go-Live & IT Handover Checklist

- **Plant:** {cfg['plant_name']} ({cfg['plant_location']})
- **Shift Profile:** {cfg['plant_shift']}
- **Live Platform URL:** {base_url}
- **API Docs (OpenAPI):** {base_url}/api/docs
- **Native MCP Endpoint:** {base_url}/mcp

---

## Phase A — Security & Plant Identity (15 mins)
- [ ] Sign in as **Plant Owner** and open `/governance`.
- [ ] Set official **Plant Name**, **Location**, and **Active Shift**.
- [ ] Enable **Production Mode** (hides demo quick-login buttons).
- [ ] Check **Revoke default public demo MCP key** and generate a fresh scoped API key for Mill IT / Edge Agents.
- [ ] Update Owner password via `/api/v1/auth/change-password` or Forgot/Reset Password flow.

## Phase B — Team Onboarding (15 mins)
- [ ] Invite **Master Dyer**, **QC Lead**, **Floor Supervisors**, and **Merchandisers** via **Invite Mill Team Member** in `/governance`.
- [ ] Share 48-hour invite links (Email via ZeptoMail/SMTP or Copy Link via WhatsApp).
- [ ] Confirm each role can sign in and only sees/executes permitted RBAC actions.

## Phase C — Master Data Load (30 mins)
- [ ] Clear sample demo records using **Clear Sample Demo Data** (`CLEAR_DEMO_DATA`).
- [ ] Download CSV templates from `/governance` for `style_orders`, `raw_materials`, and `floor_lines`.
- [ ] Export active buyer POs, fabric/trim cover, and active sewing/dye lines from Excel/Tally and upload via **Upload .CSV File**.
- [ ] Verify `/` (Season Board), `/tna` (TNA Calendar), and `/floor` (Shop Floor) reflect real mill data.

## Phase D — Floor Hardware, Alerts & ERP (Day 2–5)
- [ ] Configure real WhatsApp Business / Telegram / SMTP alert channel in `/integrations` and click **Fire Test Alert**.
- [ ] Run `texrft-edge-setup.ps1` (Windows Datacolor/Tally PC) or `texrft-edge-setup.sh` (Linux/Pi PLC gateway).
- [ ] Drop a real `.QTX` file from Datacolor/X-Rite to verify automatic CIELAB ΔE ingestion in `/dyeing`.
- [ ] Test TallyPrime XML (`http://127.0.0.1:9000`) or Odoo JSON sync in `/integrations`.
- [ ] Install the PWA on supervisor phones (Chrome/Safari -> **Add to Home Screen**).
"""
    return PlainTextResponse(
        content=doc,
        media_type="text/markdown",
        headers={"Content-Disposition": 'attachment; filename="TEXRFT_MILL_GOLIVE_CHECKLIST.md"'},
    )


# ---------------------------------------------------------------------------
# Step 4: Terms of Service, Privacy Notice & India DPDP Act 2023 Data Rights
# ---------------------------------------------------------------------------
class DpdpRequestBody(BaseModel):
    request_type: str = Field(..., pattern="^(export|correction|erasure|grievance)$")
    details: str = Field(default="", max_length=600)


@router.get("/api/v1/legal/documents")
def get_legal_documents() -> dict[str, Any]:
    conn = get_conn()
    try:
        cfg = get_runtime_security_config(conn)
    finally:
        conn.close()
    grievance_email = os.environ.get("TEXRFT_GRIEVANCE_EMAIL", "privacy@texrft.local")
    return {
        "effective_date": "2026-01-01",
        "jurisdiction": "India (DPDP Act, 2023 & DPDP Rules, 2025)",
        "plant_name": cfg["plant_name"],
        "grievance_officer_email": grievance_email,
        "retention_schedule": [
            {"category": "User Accounts & RBAC Profiles", "retention": "Active employment + 90 days post-deactivation", "legal_basis": "Contract / Legitimate Use (Employment)"},
            {"category": "Single-Use Invite & Password Reset Tokens", "retention": "Auto-expire in 1–48 hours (SHA-256 hashed)", "legal_basis": "Security Safeguard"},
            {"category": "Compliance & Quality Audit Logs", "retention": "36 months (buyer AQL & ISO 9001 traceability)", "legal_basis": "Legal / Audit Compliance"},
            {"category": "Machine Telemetry & Dye-Batch Logs", "retention": "24 months (non-personal industrial data)", "legal_basis": "Industrial Process Control"},
        ],
        "sub_processors": [
            {"name": "Render (Managed PostgreSQL & Web)", "purpose": "Application hosting & encrypted database storage", "region": "Singapore"},
            {"name": "ZeptoMail / Mill SMTP (Optional)", "purpose": "Transactional team invite & password reset emails", "region": "India / Mill-Configured"},
            {"name": "Cashfree / Stripe (Optional)", "purpose": "SaaS subscription & AI credit billing", "region": "India / Global"},
        ],
    }


@router.post("/api/v1/legal/data-request")
def submit_dpdp_data_request(
    body: DpdpRequestBody,
    user: dict[str, Any] = require_permission("copilot:ask"),
) -> dict[str, Any]:
    ticket_id = f"DPDP-{uuid.uuid4().hex[:8].upper()}"
    conn = get_conn()
    try:
        record_audit(
            conn,
            user,
            f"dpdp.request.{body.request_type}",
            "data_principal",
            ticket_id,
            body.details.strip() or f"User submitted DPDP {body.request_type} request",
        )
        exported: Optional[dict[str, Any]] = None
        if body.request_type == "export":
            u_row = conn.execute(
                "SELECT id, email, name, role, active, created_at FROM users WHERE email=?",
                (user["email"],),
            ).fetchone()
            a_rows = conn.execute(
                "SELECT action, entity_type, entity_id, detail, created_at FROM audit_logs WHERE actor_email=? ORDER BY id DESC LIMIT 50",
                (user["email"],),
            ).fetchall()
            exported = {
                "profile": dict(u_row) if u_row else user,
                "recent_audit_entries": [dict(r) for r in a_rows],
            }
        conn.commit()
        return {
            "status": "recorded",
            "ticket_id": ticket_id,
            "request_type": body.request_type,
            "message": (
                "Personal data export generated immediately."
                if body.request_type == "export"
                else f"Your DPDP {body.request_type} request ({ticket_id}) has been logged for the Data Fiduciary / Grievance Officer."
            ),
            "exported_data": exported,
        }
    finally:
        conn.close()
