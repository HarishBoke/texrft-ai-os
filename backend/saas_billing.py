from __future__ import annotations

import json
import os
import urllib.request
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from backend.db import get_conn, rows_to_dicts
from backend.db import record_audit
from backend.auth import (
    create_access_token,
    get_optional_user,
    hash_password,
)

router = APIRouter(tags=["SaaS Auth & Billing"])

PLAN_CATALOG: dict[str, dict[str, Any]] = {
    "starter_free": {
        "id": "starter_free",
        "name": "Starter Free",
        "price_inr": 0,
        "price_usd": 0,
        "monthly_credits": 100,
        "seats": 2,
        "features": [
            "100 AI & MCP credits / month",
            "Live WebSocket machine telemetry (up to 6 machines)",
            "5-Role RBAC & immutable audit trail",
            "Installable Web & Mobile PWA",
        ],
    },
    "mill_pro": {
        "id": "mill_pro",
        "name": "Mill Pro",
        "price_inr": 9999,
        "price_usd": 119,
        "monthly_credits": 2500,
        "seats": 15,
        "features": [
            "2,500 AI & MCP credits / month",
            "Unlimited OPC-UA / Modbus / MQTT machine streams",
            "Datacolor & X-Rite .qtx auto-correction + 4-Point Vision",
            "TallyPrime XML & Odoo JSON ERP sync + WhatsApp alerts",
        ],
    },
    "enterprise": {
        "id": "enterprise",
        "name": "Enterprise Mill",
        "price_inr": 29999,
        "price_usd": 349,
        "monthly_credits": 15000,
        "seats": 100,
        "features": [
            "15,000 AI & MCP credits / month",
            "Dedicated TimescaleDB / Lakehouse dbt Gold pipelines",
            "Self-hosted Ollama / vLLM private LLM integration",
            "Multi-plant genealogy quarantine & custom SLA",
        ],
    },
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


def ensure_user_org(conn: Any, user: dict[str, Any]) -> dict[str, Any]:
    row = conn.execute(
        """
        SELECT o.* FROM organizations o
        JOIN user_org_map m ON m.org_id = o.id
        WHERE m.user_email = ?
        """,
        (user["email"],),
    ).fetchone()
    if row:
        return dict(row)

    # Auto-provision personal org if user predates multi-tenant mapping
    org_id = f"ORG-{uuid.uuid4().hex[:6].upper()}"
    now = _now_iso()
    conn.execute(
        "INSERT INTO organizations VALUES (?,?,?,?,?,?,?,?)",
        (org_id, f"{user['name']} Workspace", "individual", "starter_free", 100, 100, user["email"], now),
    )
    conn.execute(
        "INSERT INTO user_org_map VALUES (?,?,?,?)",
        (user["email"], org_id, "individual", now),
    )
    conn.commit()
    return dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (org_id,)).fetchone())


class SignupRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
    account_type: str = Field(default="organization")  # individual | organization
    organization_name: str = Field(default="")


class CheckoutRequest(BaseModel):
    plan_id: str = Field(default="mill_pro")
    provider: str = Field(default="sandbox")  # sandbox | stripe | cashfree
    extra_credits: int = Field(default=0, ge=0, le=50000)


class ConsumeCreditRequest(BaseModel):
    credits: int = Field(default=1, ge=1, le=500)
    reason: str = Field(default="AI RFT Skill execution")


@router.post("/api/v1/auth/signup")
def signup_account(req: SignupRequest) -> dict[str, Any]:
    email = req.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    acct_type = "individual" if req.account_type == "individual" else "organization"
    org_name = (
        req.organization_name.strip()
        if acct_type == "organization" and req.organization_name.strip()
        else f"{req.name.strip()} ({'Personal' if acct_type == 'individual' else 'Mill'})"
    )

    conn = get_conn()
    try:
        exists = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

        uid = f"USR-{uuid.uuid4().hex[:6].upper()}"
        org_id = f"ORG-{uuid.uuid4().hex[:6].upper()}"
        now = _now_iso()
        role = "owner"
        pw_hash = hash_password(req.password)

        conn.execute(
            "INSERT INTO users (id, email, name, role, password_hash, active, created_at) VALUES (?,?,?,?,?,?,?)",
            (uid, email, req.name.strip(), role, pw_hash, 1, now),
        )
        conn.execute(
            "INSERT INTO organizations VALUES (?,?,?,?,?,?,?,?)",
            (org_id, org_name, acct_type, "starter_free", 100, 100, email, now),
        )
        conn.execute(
            "INSERT INTO user_org_map VALUES (?,?,?,?)",
            (email, org_id, acct_type, now),
        )
        conn.execute(
            "INSERT INTO credit_ledger (org_id, user_email, delta_credits, balance_after, reason, provider, reference_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (org_id, email, 100, 100, "Starter Free welcome credits", "system", f"INIT-{org_id}", now),
        )
        actor = {"id": uid, "email": email, "name": req.name.strip(), "role": role}
        record_audit(conn, actor, "ACCOUNT_SIGNUP", "organization", org_id, f"{acct_type} signup: {org_name}")
        conn.commit()
    finally:
        conn.close()

    token = create_access_token({"sub": uid, "email": email, "name": req.name.strip(), "role": role})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": uid, "email": email, "name": req.name.strip(), "role": role},
        "organization": {
            "id": org_id,
            "name": org_name,
            "account_type": acct_type,
            "plan_tier": "starter_free",
            "credits_balance": 100,
        },
    }


@router.post("/api/v1/auth/refresh")
def refresh_jwt_token(user: dict | None = Depends(get_optional_user)) -> dict[str, Any]:
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required to refresh token.")
    token = create_access_token(
        {"id": user["id"], "email": user["email"], "name": user["name"], "role": user["role"]}
    )
    return {"access_token": token, "token_type": "bearer", "user": user}


@router.get("/api/v1/billing/summary")
def get_billing_summary(user: dict | None = Depends(get_optional_user)) -> dict[str, Any]:
    gateways = {
        "stripe_configured": bool(os.environ.get("STRIPE_SECRET_KEY")),
        "cashfree_configured": bool(
            os.environ.get("CASHFREE_TEST_CLIENT_ID") and os.environ.get("CASHFREE_TEST_CLIENT_SECRET")
        ),
        "sandbox_enabled": True,
    }
    if not user:
        return {
            "authenticated": False,
            "organization": None,
            "plans": list(PLAN_CATALOG.values()),
            "gateways": gateways,
            "ledger": [],
        }

    conn = get_conn()
    try:
        org = ensure_user_org(conn, user)
        ledger = rows_to_dicts(
            conn.execute(
                "SELECT * FROM credit_ledger WHERE org_id = ? ORDER BY id DESC LIMIT 20",
                (org["id"],),
            ).fetchall()
        )
    finally:
        conn.close()

    return {
        "authenticated": True,
        "organization": org,
        "plans": list(PLAN_CATALOG.values()),
        "gateways": gateways,
        "ledger": ledger,
    }


@router.post("/api/v1/billing/checkout")
def checkout_plan_or_credits(
    req: CheckoutRequest,
    user: dict | None = Depends(get_optional_user),
) -> dict[str, Any]:
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required for billing & credit upgrades.")
    plan = PLAN_CATALOG.get(req.plan_id)
    if not plan:
        raise HTTPException(status_code=400, detail=f"Unknown plan_id: {req.plan_id}")

    credits_to_add = int(plan["monthly_credits"]) + int(req.extra_credits)
    provider = req.provider.lower().strip()
    checkout_url: str | None = None
    ref_id = f"PAY-{uuid.uuid4().hex[:8].upper()}"

    # Optional real Stripe Checkout Session creation when configured
    if provider == "stripe" and os.environ.get("STRIPE_SECRET_KEY") and plan["price_usd"] > 0:
        try:
            import stripe  # type: ignore[import-not-found]

            stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
            session = stripe.checkout.Session.create(
                mode="payment",
                line_items=[
                    {
                        "price_data": {
                            "currency": "usd",
                            "unit_amount": int(plan["price_usd"]) * 100,
                            "product_data": {"name": f"TexRFT AI — {plan['name']} ({credits_to_add} credits)"},
                        },
                        "quantity": 1,
                    }
                ],
                success_url="https://texrft-ai-os.onrender.com/billing?status=success",
                cancel_url="https://texrft-ai-os.onrender.com/billing?status=cancelled",
            )
            checkout_url = session.url
            ref_id = session.id
        except Exception:
            provider = "sandbox"

    # Optional Cashfree Sandbox order creation when configured
    elif (
        provider == "cashfree"
        and os.environ.get("CASHFREE_TEST_CLIENT_ID")
        and os.environ.get("CASHFREE_TEST_CLIENT_SECRET")
    ):
        try:
            cf_order_id = f"texrft_{uuid.uuid4().hex[:12]}"
            body = json.dumps(
                {
                    "order_id": cf_order_id,
                    "order_amount": 10.0,
                    "order_currency": "INR",
                    "customer_details": {
                        "customer_id": user["id"].replace("-", "_"),
                        "customer_email": user["email"],
                        "customer_phone": "9999999999",
                    },
                }
            ).encode("utf-8")
            cf_req = urllib.request.Request(
                "https://sandbox.cashfree.com/pg/orders",
                data=body,
                headers={
                    "Content-Type": "application/json",
                    "x-client-id": os.environ["CASHFREE_TEST_CLIENT_ID"],
                    "x-client-secret": os.environ["CASHFREE_TEST_CLIENT_SECRET"],
                    "x-api-version": "2026-01-01",
                },
                method="POST",
            )
            with urllib.request.urlopen(cf_req, timeout=8) as resp:
                cf_data = json.loads(resp.read().decode())
                ref_id = cf_data.get("order_id", cf_order_id)
        except Exception:
            provider = "sandbox"

    conn = get_conn()
    try:
        org = ensure_user_org(conn, user)
        new_balance = int(org["credits_balance"]) + credits_to_add
        now = _now_iso()
        conn.execute(
            "UPDATE organizations SET plan_tier = ?, credits_balance = ?, monthly_credit_limit = ? WHERE id = ?",
            (plan["id"], new_balance, plan["monthly_credits"], org["id"]),
        )
        conn.execute(
            "INSERT INTO credit_ledger (org_id, user_email, delta_credits, balance_after, reason, provider, reference_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (
                org["id"],
                user["email"],
                credits_to_add,
                new_balance,
                f"Plan upgrade: {plan['name']} (+{credits_to_add} credits)",
                provider,
                ref_id,
                now,
            ),
        )
        record_audit(
            conn,
            user,
            "BILLING_UPGRADE",
            "organization",
            org["id"],
            f"plan={plan['id']} +{credits_to_add} credits via {provider} ({ref_id})",
        )
        conn.commit()
        updated_org = dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (org["id"],)).fetchone())
    finally:
        conn.close()

    return {
        "ok": True,
        "provider": provider,
        "reference_id": ref_id,
        "checkout_url": checkout_url,
        "organization": updated_org,
    }


@router.post("/api/v1/billing/consume-credit")
def consume_credits(
    req: ConsumeCreditRequest,
    user: dict | None = Depends(get_optional_user),
) -> dict[str, Any]:
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required.")
    conn = get_conn()
    try:
        org = ensure_user_org(conn, user)
        if int(org["credits_balance"]) < req.credits:
            raise HTTPException(
                status_code=402,
                detail=f"Insufficient credits ({org['credits_balance']} available, {req.credits} required). Upgrade in /billing.",
            )
        new_balance = int(org["credits_balance"]) - req.credits
        now = _now_iso()
        conn.execute("UPDATE organizations SET credits_balance = ? WHERE id = ?", (new_balance, org["id"]))
        conn.execute(
            "INSERT INTO credit_ledger (org_id, user_email, delta_credits, balance_after, reason, provider, reference_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (org["id"], user["email"], -req.credits, new_balance, req.reason, "system", f"USE-{uuid.uuid4().hex[:6].upper()}", now),
        )
        conn.commit()
    finally:
        conn.close()

    return {"ok": True, "credits_remaining": new_balance, "org_id": org["id"]}
    token = create_access_token({"id": uid, "email": email, "name": req.name.strip(), "role": role})
