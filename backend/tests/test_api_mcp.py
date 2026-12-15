from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_texrft.db"
    os.environ["TEXRFT_DB_PATH"] = str(db_file)

    from backend.db import init_db
    from backend.main import app

    init_db()
    with TestClient(app) as tc:
        yield tc

    os.environ.pop("TEXRFT_DB_PATH", None)


def test_health_and_routes_manifest(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    routes = client.get("/manus-routes.json")
    assert routes.status_code == 200
    assert isinstance(routes.json()["routes"], list)
    assert len(routes.json()["routes"]) >= 5


def test_overview_and_approval_flow(client: TestClient):
    ov = client.get("/api/v1/overview")
    assert ov.status_code == 200
    data = ov.json()
    assert data["kpis"]["plant_rft_pct"] > 50
    assert len(data["style_orders"]) >= 6

    dec = client.post(
        "/api/v1/approvals/APP-01/decision",
        json={"decision": "approved", "reviewer": "Jignesh Patel"},
    )
    assert dec.status_code == 200
    assert dec.json()["status"] == "approved"

    # Approving APP-01 should also update DB-4091 to PASS
    batches = client.get("/api/v1/dyeing/batches").json()["batches"]
    db4091 = next(b for b in batches if b["id"] == "DB-4091")
    assert db4091["rft_status"] == "PASS"


def test_dyeing_shade_prediction_and_correction(client: TestClient):
    pred = client.post(
        "/api/v1/dyeing/predict",
        json={
            "substrate": "Poly-Cotton 65/35 Fleece",
            "dye_class": "Reactive",
            "target_l": 22.4,
            "target_a": 2.1,
            "target_b": -18.6,
            "actual_l": 24.5,
            "actual_a": 3.0,
            "actual_b": -16.8,
            "bath_ph": 10.1,
            "bath_temp_c": 63.5,
            "liquor_ratio": 8.6,
            "batch_weight_kg": 500,
        },
    )
    assert pred.status_code == 200
    body = pred.json()
    assert body["delta_e_cmc"] > 0.85
    assert body["rft_status"] in ("CORRECTIVE_DOSE", "REDYE_RISK")
    assert len(body["dosing_recommendations"]) >= 2
    assert len(body["process_warnings"]) >= 1
    assert body["water_saved_liters"] > 3000

    fix = client.post("/api/v1/dyeing/batches/DB-4092/apply-correction")
    assert fix.status_code == 200
    assert fix.json()["batch"]["rft_status"] == "PASS"


def test_vision_4point_scan_and_decision(client: TestClient):
    scan = client.post(
        "/api/v1/vision/scan",
        json={
            "roll_code": "RL-TEST-01",
            "style_code": "SW-12",
            "fabric_name": "Cotton Fleece 240 GSM",
            "supplier": "Test Mill",
            "length_yd": 100,
            "width_in": 60,
            "gsm_target": 240,
            "gsm_actual": 238,
            "defects": {"holes": 4, "slubs": 5, "oil_stains": 3, "barre": 3, "shade_drift": 2},
        },
    )
    assert scan.status_code == 200
    roll = scan.json()["roll"]
    assert roll["points_per_100_sqyd"] > 24.0
    assert roll["decision"] == "Quarantined"

    override = client.post(
        f"/api/v1/vision/rolls/{roll['id']}/decision",
        json={"decision": "Released", "reason": "Defects mapped out of marker"},
    )
    assert override.status_code == 200
    assert override.json()["decision"] == "Released"


def test_floor_rebalance_and_defect_logging(client: TestClient):
    before = client.get("/api/v1/floor").json()
    s2_before = next(l for l in before["lines"] if l["id"] == "L-S2")

    reb = client.post("/api/v1/floor/lines/L-S2/rebalance")
    assert reb.status_code == 200
    assert reb.json()["line"]["efficiency_pct"] > s2_before["efficiency_pct"]

    log_d = client.post(
        "/api/v1/floor/defects",
        json={"line_id": "L-S2", "defect_type": "Broken or skipped stitch", "count": 4},
    )
    assert log_d.status_code == 200
    assert log_d.json()["added"] == 4


def test_mcp_protocol_end_to_end(client: TestClient):
    # 1. Initialize
    init_res = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    )
    assert init_res.status_code == 200
    assert init_res.json()["result"]["serverInfo"]["name"] == "texrft-ai-mcp"

    # 2. List tools
    tools_res = client.post("/mcp", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    tools = tools_res.json()["result"]["tools"]
    assert len(tools) == 8

    # 3. Call shade prediction tool
    call_res = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "predict_style_aql_readiness",
                "arguments": {"style_code": "RP-14"},
            },
        },
    )
    assert call_res.status_code == 200
    structured = call_res.json()["result"]["structuredContent"]
    assert structured["style_code"] == "RP-14"
    assert structured["aql_pass_probability_pct"] > 90.0

    # 4. Read MCP resource
    res_read = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "resources/read",
            "params": {"uri": "texrft://plant/overview"},
        },
    )
    assert res_read.status_code == 200
    assert len(res_read.json()["result"]["contents"]) == 1

    # 5. Copilot ask
    cop = client.post("/api/v1/copilot/ask", json={"question": "Which dye batches need correction?"})
    assert cop.status_code == 200
    assert "DB-4091" in cop.json()["answer"] or "Dye-House" in cop.json()["answer"]
