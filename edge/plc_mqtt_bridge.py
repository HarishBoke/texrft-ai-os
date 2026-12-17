#!/usr/bin/env python3
"""
TexRFT AI Edge Agent — Dye-Jet PLC / Mosquitto MQTT Bridge.
Forwards live Thies / Fong's / Sclavos dye-controller telemetry JSON
(water hardness, bath pH, liquor ratio, steam bar, peak temp) to TexRFT AI.
"""
from __future__ import annotations

import json
import os
import urllib.request


def push_telemetry(payload: dict) -> dict:
    api_url = os.environ.get("TEXRFT_API_URL", "http://127.0.0.1:3000").rstrip("/")
    api_key = os.environ.get("TEXRFT_API_KEY", "texrft_live_demo_rft_key_2026")
    req = urllib.request.Request(
        f"{api_url}/api/v1/integrations/edge/plc-telemetry",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


if __name__ == "__main__":
    sample = {
        "machine_id": "Soft-Flow Jet J-02",
        "batch_id": "DB-4091",
        "water_hardness_ppm": 38.0,
        "tds_ppm": 220.0,
        "bath_ph": 10.7,
        "liquor_ratio": 7.6,
        "steam_bar": 4.9,
        "temp_peak_c": 60.2,
    }
    print(json.dumps(push_telemetry(sample), indent=2))
