from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException

from backend.db import get_conn

JWT_SECRET = os.environ.get("TEXRFT_JWT_SECRET", "texrft-ga-local-dev-secret-change-in-prod-2026")
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = 24

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "owner": {"*"},
    "master_dyer": {"dyeing:write", "agents:run", "copilot:ask", "export:csv", "schedules:run"},
    "qc_lead": {"vision:write", "dispatch:write", "agents:run", "copilot:ask", "export:csv"},
    "floor_supervisor": {"floor:write", "agents:run", "copilot:ask"},
    "merchandiser": {"orders:write", "tna:write", "dispatch:write", "agents:run", "copilot:ask", "export:csv"},
}


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def generate_api_key() -> tuple[str, str, str]:
    raw = f"texrft_live_{secrets.token_urlsafe(24)}"
    prefix = raw[:18] + "…"
    return raw, prefix, hash_api_key(raw)


def create_access_token(user: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=JWT_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def has_permission(role: str, perm: str) -> bool:
    perms = ROLE_PERMISSIONS.get(role, set())
    return "*" in perms or perm in perms


def authenticate_bearer(
    authorization: Optional[str], conn: sqlite3.Connection
) -> Optional[dict[str, Any]]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Invalid Authorization header format")
    token = parts[1].strip()

    # 1. Check API key format
    if token.startswith("texrft_live_"):
        key_hash = hash_api_key(token)
        row = conn.execute(
            "SELECT * FROM api_keys WHERE key_hash=? AND revoked=0", (key_hash,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="Invalid or revoked API key")
        k = dict(row)
        scopes = set(json.loads(k["scopes_json"]))
        return {
            "id": k["id"],
            "email": f"apikey:{k['name']}@texrft.local",
            "name": f"API Key ({k['name']})",
            "role": "owner" if "api:write" in scopes else "merchandiser",
            "scopes": list(scopes),
            "auth_type": "api_key",
        }

    # 2. Decode JWT
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        return {
            "id": payload["sub"],
            "email": payload["email"],
            "name": payload["name"],
            "role": payload["role"],
            "scopes": list(ROLE_PERMISSIONS.get(payload["role"], set())),
            "auth_type": "jwt",
        }
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=401, detail="Session token expired; please sign in again") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=401, detail="Invalid session token") from exc


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
) -> Optional[dict[str, Any]]:
    if not authorization:
        return None
    conn = get_conn()
    try:
        return authenticate_bearer(authorization, conn)
    finally:
        conn.close()


def require_permission(perm: str):
    def _dep(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
        if not authorization:
            raise HTTPException(
                status_code=401,
                detail=f"Authentication required for '{perm}'. Sign in via /api/v1/auth/login or pass a Bearer API key.",
            )
        conn = get_conn()
        try:
            user = authenticate_bearer(authorization, conn)
            if not user:
                raise HTTPException(status_code=401, detail="Authentication required")
            if not has_permission(user["role"], perm):
                raise HTTPException(
                    status_code=403,
                    detail=f"Role '{user['role']}' does not have '{perm}' permission. Contact Plant Owner.",
                )
            return user
        finally:
            conn.close()

    return Depends(_dep)


def require_roles(*allowed_roles: str):
    def _dep(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
        if not authorization:
            raise HTTPException(
                status_code=401,
                detail="Authentication required. Sign in via /api/v1/auth/login or pass a Bearer API key.",
            )
        conn = get_conn()
        try:
            user = authenticate_bearer(authorization, conn)
            if not user:
                raise HTTPException(status_code=401, detail="Authentication required")
            if user["role"] not in allowed_roles and user["role"] != "owner":
                raise HTTPException(
                    status_code=403,
                    detail=f"Role '{user['role']}' is not authorized. Allowed: {', '.join(allowed_roles)}.",
                )
            return user
        finally:
            conn.close()

    return _dep
