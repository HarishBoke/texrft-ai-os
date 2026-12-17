#!/usr/bin/env python3
"""
TexRFT AI Edge Agent — 4-Point Fabric Vision Camera Bridge (ONNX / YOLO).
Posts real-time defect bounding-box counts & rotary meter-encoder positions
from an industrial inspection frame camera to TexRFT AI.
"""
from __future__ import annotations

import json
import os
import urllib.request


def push_roll_inspection(payload: dict) -> dict:
    api_url = os.environ.get("TEXRFT_API_URL", "http://127.0.0.1:3000").rstrip("/")
    api_key = os.environ.get("TEXRFT_API_KEY", "texrft_live_demo_rft_key_2026")
    req = urllib.request.Request(
        f"{api_url}/api/v1/integrations/edge/vision-frame",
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
        "camera_id": "CAM-FRAME-01",
        "roll_code": "RL-26-8905",
        "style_code": "SW-12",
        "fabric_name": "30s Combed Fleece",
        "supplier": "Bhiwandi Knits",
        "length_yd": 120.0,
        "width_in": 60.0,
        "gsm_target": 240.0,
        "gsm_actual": 241.5,
        "detections": [
            {"label": "slubs", "meter": 14.2, "confidence": 0.95},
            {"label": "oil_stains", "meter": 63.8, "confidence": 0.92},
        ],
    }
    print(json.dumps(push_roll_inspection(sample), indent=2))
