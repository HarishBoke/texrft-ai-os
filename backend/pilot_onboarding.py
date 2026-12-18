from __future__ import annotations

import hashlib
import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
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
