from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_texrft_ga.db"
    os.environ["TEXRFT_DB_PATH"] = str(db_file)
    os.environ["TEXRFT_DISABLE_SCHEDULER"] = "1"

    from backend.db import init_db
    from backend.main import app

    init_db()
    with TestClient(app) as tc:
        yield tc

    os.environ.pop("TEXRFT_DB_PATH", None)
    os.environ.pop("TEXRFT_DISABLE_SCHEDULER", None)


def _login_headers(client: TestClient, email: str, password: str = "TexRFT@2026") -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_routes_manifest(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["version"] == "2.0.0-ga"

    routes = client.get("/manus-routes.json")
    assert routes.status_code == 200
    assert len(routes.json()["routes"]) >= 8


def test_rbac_enforcement_and_audit_trail(client: TestClient):
    # 1. Unauthenticated write must return 401
    unauth = client.post("/api/v1/approvals/APP-01/decision", json={"decision": "approved"})
    assert unauth.status_code == 401

    # 2. Floor supervisor cannot approve Owner PO (403 Forbidden)
    sup_headers = _login_headers(client, "keval@taptitextiles.in")
    forbidden = client.post(
        "/api/v1/approvals/APP-01/decision",
        json={"decision": "approved"},
        headers=sup_headers,
    )
    assert forbidden.status_code == 403

    # 3. Owner CAN approve and audit log is recorded
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")
    ok = client.post(
        "/api/v1/approvals/APP-01/decision",
        json={"decision": "approved"},
        headers=owner_headers,
    )
    assert ok.status_code == 200

    # Approving APP-01 should update DB-4091 to PASS
    batches = client.get("/api/v1/dyeing/batches").json()["batches"]
    assert next(b for b in batches if b["id"] == "DB-4091")["rft_status"] == "PASS"

    # Verify audit trail recorded APPROVAL_APPROVED
    logs = client.get("/api/v1/audit-logs").json()["audit_logs"]
    assert any(l["action"] == "APPROVAL_APPROVED" and l["entity_id"] == "APP-01" for l in logs)


def test_api_key_lifecycle_and_mcp_auth(client: TestClient):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")
    created = client.post(
        "/api/v1/api-keys",
        json={"name": "CI Test Agent", "scopes": ["mcp:read", "mcp:write", "api:write"]},
        headers=owner_headers,
    )
    assert created.status_code == 200
    raw_key = created.json()["raw_key"]
    key_id = created.json()["id"]
    assert raw_key.startswith("texrft_live_")

    # Use API key against /mcp
    mcp_ok = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert mcp_ok.status_code == 200
    assert len(mcp_ok.json()["result"]["tools"]) >= 11

    # Revoke key and verify rejection
    rev = client.delete(f"/api/v1/api-keys/{key_id}", headers=owner_headers)
    assert rev.status_code == 200
    mcp_denied = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        headers={"Authorization": f"Bearer {raw_key}"},
    )
    assert mcp_denied.status_code == 401


def test_style_order_crud_and_csv_export(client: TestClient):
    merch_headers = _login_headers(client, "priya@taptitextiles.in")
    created = client.post(
        "/api/v1/orders",
        json={
            "style_code": "JK-99",
            "style_name": "JK-99 Monsoon Shell Jacket",
            "buyer": "Deccan Outdoor",
            "buyer_city": "Pune",
            "season": "NE Monsoon",
            "order_qty": 3000,
            "pcs_per_carton": 30,
            "ex_factory_date": "18 Feb",
            "days_to_dispatch": 32,
            "order_value_inr": 1950000,
        },
        headers=merch_headers,
    )
    assert created.status_code == 200
    oid = created.json()["id"]

    csv_res = client.get("/api/v1/export/orders.csv")
    assert csv_res.status_code == 200
    assert "JK-99" in csv_res.text

    del_res = client.delete(f"/api/v1/orders/{oid}", headers=merch_headers)
    assert del_res.status_code == 200


def test_spectro_qtx_upload_and_dye_correction(client: TestClient):
    dyer_headers = _login_headers(client, "meera@taptitextiles.in")
    qtx_sample = (
        "[STANDARD]\n"
        "BATCH_ID=DB-QTX9\n"
        "STYLE_CODE=SW-12\n"
        "STD_NAME=Indigo Royal QTX\n"
        "STD_L=28.5\nSTD_A=3.2\nSTD_B=-21.0\n"
        "[BATCH]\n"
        "BAT_L=30.4\nBAT_A=4.0\nBAT_B=-19.4\n"
        "BATH_PH=10.2\nBATH_TEMP=61.5\nWEIGHT_KG=480\n"
    )
    up = client.post(
        "/api/v1/dyeing/upload-spectro",
        files={"file": ("datacolor_sample.qtx", qtx_sample.encode("utf-8"), "text/plain")},
        headers=dyer_headers,
    )
    assert up.status_code == 200
    assert up.json()["ingested_count"] == 1
    assert up.json()["batches"][0]["id"] == "DB-QTX9"
    assert up.json()["batches"][0]["delta_e"] > 0.85

    fix = client.post("/api/v1/dyeing/batches/DB-QTX9/apply-correction", headers=dyer_headers)
    assert fix.status_code == 200
    assert fix.json()["batch"]["rft_status"] == "PASS"


def test_vision_floor_and_schedules(client: TestClient):
    qc_headers = _login_headers(client, "kiran@taptitextiles.in")
    scan = client.post(
        "/api/v1/vision/scan",
        json={
            "roll_code": "RL-GA-01",
            "style_code": "SW-12",
            "fabric_name": "Cotton Fleece 240 GSM",
            "supplier": "Test Mill",
            "length_yd": 100,
            "width_in": 60,
            "gsm_target": 240,
            "gsm_actual": 238,
            "defects": {"holes": 4, "slubs": 4, "oil_stains": 3, "barre": 3, "shade_drift": 2},
        },
        headers=qc_headers,
    )
    assert scan.status_code == 200
    assert scan.json()["roll"]["decision"] == "Quarantined"

    sup_headers = _login_headers(client, "keval@taptitextiles.in")
    reb = client.post("/api/v1/floor/lines/L-S2/rebalance", headers=sup_headers)
    assert reb.status_code == 200

    scheds = client.get("/api/v1/schedules").json()["schedules"]
    assert len(scheds) == 3
    run_s = client.post("/api/v1/schedules/job-dye-telemetry/run", headers=sup_headers)
    assert run_s.status_code == 200
    assert run_s.json()["agent_id"] == "agent-shade"


def test_phase1_floor_sme_and_mcp_tools(client):
    # 1. Summary + Yarn Lot trace
    res = client.get("/api/v1/floor-sme/summary?query=YL-26-4401")
    assert res.status_code == 200
    body = res.json()
    assert len(body["genealogy"]) == 2
    assert body["kpis"]["metamerism_alerts"] >= 1

    # 2. Cascade quarantine requires auth and updates all matching yarn lot rows
    qc_headers = _login_headers(client, "kiran@taptitextiles.in")
    q = client.post(
        "/api/v1/floor-sme/genealogy/GEN-01/quarantine",
        json={"reason": "Shade variance in yarn lot", "cascade_yarn_lot": True},
        headers=qc_headers,
    )
    assert q.status_code == 200
    assert q.json()["affected_lots"] == 2

    # 3. Multi-illuminant lab-dip metamerism detection
    dyer_headers = _login_headers(client, "meera@taptitextiles.in")
    ld = client.post(
        "/api/v1/floor-sme/lab-dips",
        json={
            "style_code": "SW-12",
            "shade_name": "Test Navy",
            "buyer": "Satluj",
            "option_code": "Opt D",
            "delta_e_d65": 0.40,
            "delta_e_tl84": 0.95,
            "delta_e_cwf": 0.88,
        },
        headers=dyer_headers,
    )
    assert ld.status_code == 200
    assert ld.json()["lab_dip"]["metamerism_flag"] == 1

    # 4. Pre-dyeing water hardness gate blocks > 60 ppm
    wg = client.post(
        "/api/v1/floor-sme/process-checks",
        json={
            "batch_id": "DB-4091",
            "water_hardness_ppm": 72.0,
            "tds_ppm": 480.0,
            "bath_ph": 10.9,
            "liquor_ratio": 8.0,
            "steam_bar": 4.5,
            "temp_peak_c": 60.0,
        },
        headers=dyer_headers,
    )
    assert wg.status_code == 200
    assert wg.json()["process_log"]["gate_status"] == "BLOCK"

    # 5. Offline-idempotent 7-piece Traffic-Light QC audit
    sup_headers = _login_headers(client, "keval@taptitextiles.in")
    tls_payload = {
        "line_id": "L-STITCH-2",
        "operator_name": "Suresh Makwana",
        "operation_name": "Hot-Melt Seam Taping",
        "style_code": "RS-22",
        "pieces_checked": 7,
        "defects_found": 2,
        "defect_notes": "Seam bubble",
        "client_offline_id": "offline-test-uuid-001",
    }
    t1 = client.post("/api/v1/floor-sme/traffic-light", json=tls_payload, headers=sup_headers)
    assert t1.status_code == 200
    assert t1.json()["audit"]["light"] == "RED"
    assert t1.json()["deduplicated"] is False

    t2 = client.post("/api/v1/floor-sme/traffic-light", json=tls_payload, headers=sup_headers)
    assert t2.status_code == 200
    assert t2.json()["deduplicated"] is True

    # 6. Phase 1 MCP tools (now 11 tools total)
    mcp_list = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 11, "method": "tools/list", "params": {}},
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_list.status_code == 200
    assert len(mcp_list.json()["result"]["tools"]) >= 11

    mcp_trace = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 12,
            "method": "tools/call",
            "params": {"name": "trace_lot_genealogy", "arguments": {"query": "DB-4091"}},
        },
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_trace.status_code == 200
    assert mcp_trace.json()["result"]["structuredContent"]["matched_lots"] == 2


def test_phase2_and_phase3_platform_edge_erp(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    # 1. Pluggable Open-Source LLM config
    cfg = client.put(
        "/api/v1/platform/llm-config",
        json={"provider": "ollama", "base_url": "http://localhost:11434/v1", "model": "qwen2.5:7b", "timeout_sec": 8},
        headers=owner_headers,
    )
    assert cfg.status_code == 200
    assert cfg.json()["config"]["provider"] == "ollama"

    # 2. Alert channel creation & escalation dispatch
    ch = client.post(
        "/api/v1/platform/alerts/channels",
        json={"name": "Plant n8n Hook", "channel_type": "webhook", "target": "https://n8n.local/hook", "min_severity": "warning"},
        headers=owner_headers,
    )
    assert ch.status_code == 200
    tst = client.post(
        "/api/v1/platform/alerts/test",
        json={"event_type": "DYE_DRIFT", "severity": "critical", "message": "Test escalation"},
        headers=owner_headers,
    )
    assert tst.status_code == 200
    assert tst.json()["dispatched_count"] >= 3

    # 3. Prometheus /metrics endpoint
    met = client.get("/metrics")
    assert met.status_code == 200
    assert "texrft_plant_rft_pct" in met.text
    assert "texrft_red_traffic_light_total" in met.text

    # 4. Edge PLC MQTT Telemetry ingestion
    plc = client.post(
        "/api/v1/integrations/edge/plc-telemetry",
        json={
            "machine_id": "Soft-Flow Jet J-02",
            "batch_id": "DB-4091",
            "water_hardness_ppm": 35.0,
            "tds_ppm": 200.0,
            "bath_ph": 10.6,
            "liquor_ratio": 7.5,
            "steam_bar": 4.8,
            "temp_peak_c": 60.0,
        },
        headers=owner_headers,
    )
    assert plc.status_code == 200
    assert plc.json()["gate_status"] == "PASS"

    # 5. Edge ONNX Vision Camera ingestion
    vis = client.post(
        "/api/v1/integrations/edge/vision-frame",
        json={
            "camera_id": "CAM-01",
            "roll_code": "RL-EDGE-999",
            "style_code": "SW-12",
            "fabric_name": "30s Fleece",
            "supplier": "Bhiwandi Knits",
            "length_yd": 100.0,
            "width_in": 60.0,
            "gsm_target": 240.0,
            "gsm_actual": 241.0,
            "detections": [{"label": "slubs", "meter": 10.0, "confidence": 0.95}],
        },
        headers=owner_headers,
    )
    assert vis.status_code == 200
    assert vis.json()["decision"] == "Released"

    # 6. TallyPrime XML & Odoo JSON ERP sync payloads
    tally = client.post(
        "/api/v1/integrations/erp/sync",
        json={"connector": "tallyprime_xml", "entity": "style_orders"},
        headers=owner_headers,
    )
    assert tally.status_code == 200
    assert "<ENVELOPE>" in tally.json()["payload"]

    odoo = client.post(
        "/api/v1/integrations/erp/sync",
        json={"connector": "odoo_json", "entity": "trims_bom"},
        headers=owner_headers,
    )
    assert odoo.status_code == 200
    assert odoo.json()["payload"]["connector"] == "odoo_json"


def test_skills_and_connectors_api_and_mcp(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    sk = client.get("/api/v1/skills")
    assert sk.status_code == 200
    assert sk.json()["count"] == 6

    ex = client.post(
        "/api/v1/skills/skill-shade-remedy/execute",
        json={"params": {}},
        headers=owner_headers,
    )
    assert ex.status_code == 200
    assert "drifted dye batch" in ex.json()["summary"]

    cat = client.get("/api/v1/connectors/catalog")
    assert cat.status_code == 200
    assert cat.json()["count"] >= 10

    # Verify all 14 native MCP tools
    mcp_list = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 99, "method": "tools/list", "params": {}},
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_list.status_code == 200
    assert len(mcp_list.json()["result"]["tools"]) >= 14

    mcp_skill = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 100,
            "method": "tools/call",
            "params": {"name": "execute_rft_skill", "arguments": {"skill_id": "skill-aql-dispatch-pack"}},
        },
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_skill.status_code == 200
    assert "AQL 2.5" in mcp_skill.json()["result"]["structuredContent"]["summary"]


def test_realtime_telemetry_websocket_and_data_engineering(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    # 1. Snapshot
    snap = client.get("/api/v1/telemetry/snapshot")
    assert snap.status_code == 200
    assert len(snap.json()["machines"]) == 6

    # 2. Live anomaly ingestion
    ing = client.post(
        "/api/v1/telemetry/ingest",
        json={
            "machine_id": "JET-01",
            "machine_name": "Thies Soft-Flow Dye Jet 1",
            "machine_type": "Dyeing Jet",
            "protocol": "OPC-UA -> MQTT",
            "style_code": "SW-12",
            "batch_id": "DB-4091",
            "metrics": {"temp_c": 63.5, "bath_ph": 11.8, "delta_e_pred": 1.42},
        },
        headers=owner_headers,
    )
    assert ing.status_code == 200
    assert ing.json()["frame"]["anomaly"] is True

    # 3. Lakehouse NDJSON export
    ndjson = client.get("/api/v1/telemetry/export.ndjson")
    assert ndjson.status_code == 200
    assert "JET-01" in ndjson.text

    # 4. Real WebSocket /ws/telemetry live frame
    with client.websocket_connect("/ws/telemetry") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "tick"
        assert len(msg["machines"]) == 6

    # 5. All 16 native MCP tools live
    mcp_list = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 200, "method": "tools/list", "params": {}},
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_list.status_code == 200
    assert len(mcp_list.json()["result"]["tools"]) == 16


def test_self_serve_signup_multitenant_and_billing_credits(client):
    # 1. Self-serve Organization Sign-Up (+100 welcome credits)
    su = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Rajesh Verma",
            "email": "rajesh@suratknits.in",
            "password": "StrongPassword@2026",
            "account_type": "organization",
            "organization_name": "Surat Knits Unit 2",
        },
    )
    assert su.status_code == 200
    su_data = su.json()
    assert su_data["organization"]["plan_tier"] == "starter_free"
    assert su_data["organization"]["credits_balance"] == 100
    headers = {"Authorization": f"Bearer {su_data['access_token']}"}

    # 2. JWT Token Refresh
    ref = client.post("/api/v1/auth/refresh", headers=headers)
    assert ref.status_code == 200
    assert ref.json()["access_token"]

    # 3. Consume 10 AI credits
    use = client.post(
        "/api/v1/billing/consume-credit",
        json={"credits": 10, "reason": "Shade prediction skill"},
        headers=headers,
    )
    assert use.status_code == 200
    assert use.json()["credits_remaining"] == 90

    # 4. Upgrade to Mill Pro (+2500 credits) & verify credit ledger
    up = client.post(
        "/api/v1/billing/checkout",
        json={"plan_id": "mill_pro", "provider": "sandbox"},
        headers=headers,
    )
    assert up.status_code == 200
    assert up.json()["organization"]["plan_tier"] == "mill_pro"
    assert up.json()["organization"]["credits_balance"] == 2590

    summary = client.get("/api/v1/billing/summary", headers=headers)
    assert summary.status_code == 200
    assert len(summary.json()["ledger"]) >= 3


def test_pilot_security_hardening_invites_and_password_reset(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    # 1. Public runtime config
    cfg = client.get("/api/v1/system/config")
    assert cfg.status_code == 200
    assert cfg.json()["demo_mode"] is True

    # 2. Owner invites a real mill Master Dyer
    inv = client.post(
        "/api/v1/auth/invite",
        json={"name": "Ramesh Solanki", "email": "ramesh@realmill.in", "role": "master_dyer"},
        headers=owner_headers,
    )
    assert inv.status_code == 200
    inv_token = inv.json()["invite_token"]
    assert inv_token.startswith("inv_")

    # 3. Invited user accepts invite & sets password -> gets live JWT
    acc = client.post(
        "/api/v1/auth/accept-invite",
        json={"token": inv_token, "password": "MillPassword@2026"},
    )
    assert acc.status_code == 200
    assert acc.json()["user"]["role"] == "master_dyer"
    assert acc.json()["access_token"]

    # Reusing invite token must fail
    acc2 = client.post(
        "/api/v1/auth/accept-invite",
        json={"token": inv_token, "password": "AnotherPassword@2026"},
    )
    assert acc2.status_code == 400

    # 4. Forgot password -> reset password -> login with new password
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "ramesh@realmill.in"})
    assert fp.status_code == 200
    rst_token = fp.json()["dev_reset_token"]
    rp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": rst_token, "new_password": "NewMillPass@2026"},
    )
    assert rp.status_code == 200
    relogin = client.post(
        "/api/v1/auth/login",
        json={"email": "ramesh@realmill.in", "password": "NewMillPass@2026"},
    )
    assert relogin.status_code == 200

    # 5. Owner enables Production Mode, revokes default demo MCP key, and renames plant
    sec = client.put(
        "/api/v1/system/security",
        json={
            "demo_mode": False,
            "mcp_demo_key_enabled": False,
            "plant_name": "Kaveri Export Knits",
            "plant_location": "Tiruppur, TN",
        },
        headers=owner_headers,
    )
    assert sec.status_code == 200
    ov = client.get("/api/v1/overview")
    assert ov.json()["plant"]["name"] == "Kaveri Export Knits"

    # Default demo MCP key must now be rejected (401)
    mcp_blocked = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 301, "method": "tools/list", "params": {}},
        headers={"X-API-Key": "texrft_live_demo_rft_key_2026"},
    )
    assert mcp_blocked.status_code == 401


def test_mill_onboarding_csv_import_and_demo_reset(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    # 1. Download CSV templates
    for entity in ("style_orders", "raw_materials", "floor_lines"):
        tpl = client.get(f"/api/v1/onboarding/template/{entity}.csv")
        assert tpl.status_code == 200
        assert "," in tpl.text

    # 2. Import real mill Style Order via CSV upload
    csv_orders = (
        "style_code,style_name,buyer,buyer_city,season,order_qty,ex_factory_date,days_to_dispatch,order_value_inr\n"
        "TP-99,TP-99 Supima Polo,Nordic Apparel,Mumbai,SS26,4500,25 Feb,20,2250000\n"
    )
    imp = client.post(
        "/api/v1/onboarding/import/style_orders",
        files={"file": ("orders.csv", csv_orders.encode("utf-8"), "text/csv")},
        data={"replace_existing": "false"},
        headers=owner_headers,
    )
    assert imp.status_code == 200
    assert imp.json()["imported"] == 1

    # 3. Safe demo reset requires exact confirmation string
    bad = client.post(
        "/api/v1/onboarding/reset-demo-data",
        json={"confirmation": "WRONG"},
        headers=owner_headers,
    )
    assert bad.status_code == 400

    ok = client.post(
        "/api/v1/onboarding/reset-demo-data",
        json={"confirmation": "CLEAR_DEMO_DATA"},
        headers=owner_headers,
    )
    assert ok.status_code == 200
    assert ok.json()["cleared"]["style_orders"] >= 1

    # Users must remain intact after demo reset
    users = client.get("/api/v1/auth/users", headers=owner_headers)
    assert users.status_code == 200
    assert len(users.json()["users"]) >= 5


def test_mill_edge_installer_and_handover_kit(client):
    sh = client.get("/api/v1/onboarding/edge-installer.sh")
    assert sh.status_code == 200
    assert "TEXRFT_API_URL=" in sh.text
    assert "datacolor_qtx_watcher.py" in sh.text

    ps1 = client.get("/api/v1/onboarding/edge-installer.ps1")
    assert ps1.status_code == 200
    assert "C:\\TexRFT-Edge" in ps1.text
    assert "TALLY_XML_URL=" in ps1.text

    md = client.get("/api/v1/onboarding/handover-checklist.md")
    assert md.status_code == 200
    assert "Day-1 Mill Pilot Go-Live" in md.text
    assert "CLEAR_DEMO_DATA" in md.text


def test_legal_dpdp_documents_and_data_rights(client):
    owner_headers = _login_headers(client, "jignesh@taptitextiles.in")

    docs = client.get("/api/v1/legal/documents")
    assert docs.status_code == 200
    body = docs.json()
    assert "DPDP Act, 2023" in body["jurisdiction"]
    assert len(body["retention_schedule"]) >= 4
    assert len(body["sub_processors"]) >= 3

    exp = client.post(
        "/api/v1/legal/data-request",
        json={"request_type": "export", "details": "Self-service DPDP access check"},
        headers=owner_headers,
    )
    assert exp.status_code == 200
    exp_d = exp.json()
    assert exp_d["ticket_id"].startswith("DPDP-")
    assert exp_d["exported_data"]["profile"]["email"] == "jignesh@taptitextiles.in"
