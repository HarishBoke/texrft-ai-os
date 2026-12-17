#!/usr/bin/env python3
"""
TexRFT AI Data Engineering — Open-Source MQTT / Redpanda Stream Worker.
Subscribes to factory floor PLC topics (OPC-UA / Modbus -> Eclipse Mosquitto MQTT)
and streams validated JSON payloads into TexRFT AI's real-time ingestion endpoint.

Production usage with paho-mqtt:
  pip install paho-mqtt
  TEXRFT_API_URL=https://texrft-ai-os.onrender.com TEXRFT_API_KEY=texrft_live_... \
    python3 data_engineering/mqtt_stream_worker.py --broker localhost --topic "mill/+/telemetry"
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request


def forward_to_texrft(api_url: str, api_key: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"{api_url.rstrip('/')}/api/v1/telemetry/ingest",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--broker", default="localhost")
    parser.add_argument("--port", type=int, default=1883)
    parser.add_argument("--topic", default="mill/+/telemetry")
    args = parser.parse_args()

    api_url = os.environ.get("TEXRFT_API_URL", "http://127.0.0.1:3000")
    api_key = os.environ.get("TEXRFT_API_KEY", "texrft_live_demo_rft_key_2026")

    try:
        import paho.mqtt.client as mqtt  # type: ignore
    except ImportError:
        print("paho-mqtt not installed. Sending single verification frame instead...")
        res = forward_to_texrft(
            api_url,
            api_key,
            {
                "machine_id": "JET-01",
                "machine_name": "Thies Soft-Flow Dye Jet 1",
                "machine_type": "Dyeing Jet",
                "protocol": "OPC-UA -> MQTT",
                "style_code": "SW-12",
                "batch_id": "DB-4091",
                "metrics": {"temp_c": 61.2, "bath_ph": 10.7, "pressure_bar": 3.4, "liquor_ratio": 7.6, "delta_e_pred": 0.64},
            },
        )
        print(json.dumps(res, indent=2))
        return

    def on_message(_client, _userdata, msg):
        try:
            payload = json.loads(msg.payload.decode("utf-8"))
            res = forward_to_texrft(api_url, api_key, payload)
            print(f"[STREAM OK] {msg.topic} -> anomaly={res['frame']['anomaly']}")
        except Exception as exc:
            print(f"[STREAM ERR] {msg.topic}: {exc}")

    client = mqtt.Client()
    client.on_message = on_message
    client.connect(args.broker, args.port, 60)
    client.subscribe(args.topic)
    print(f"[TexRFT Stream Worker] Subscribed to mqtt://{args.broker}:{args.port}/{args.topic}")
    client.loop_forever()


if __name__ == "__main__":
    main()
