from __future__ import annotations

import json
import os
import urllib.request
from typing import Any

from backend.db import _now_iso, get_conn

DEFAULT_LLM_CONFIG = {
    "provider": os.environ.get("TEXRFT_LLM_PROVIDER", "deterministic"),
    "base_url": os.environ.get("TEXRFT_LLM_BASE_URL", "http://localhost:11434/v1"),
    "model": os.environ.get("TEXRFT_LLM_MODEL", "qwen2.5:7b"),
    "api_key_set": bool(os.environ.get("TEXRFT_LLM_API_KEY", "")),
    "timeout_sec": 12,
}


def get_llm_config() -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT value_json FROM platform_settings WHERE key='llm_config'"
        ).fetchone()
        if row:
            cfg = json.loads(row["value_json"])
            return {**DEFAULT_LLM_CONFIG, **cfg}
        return dict(DEFAULT_LLM_CONFIG)
    finally:
        conn.close()


def save_llm_config(payload: dict[str, Any]) -> dict[str, Any]:
    current = get_llm_config()
    updated = {
        "provider": payload.get("provider", current["provider"]),
        "base_url": payload.get("base_url", current["base_url"]).rstrip("/"),
        "model": payload.get("model", current["model"]),
        "api_key_set": bool(payload.get("api_key")) or current.get("api_key_set", False),
        "timeout_sec": int(payload.get("timeout_sec", current.get("timeout_sec", 12))),
    }
    if payload.get("api_key"):
        os.environ["TEXRFT_LLM_API_KEY"] = str(payload["api_key"])
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO platform_settings (key, value_json, updated_at)
            VALUES (?,?,?)
            ON CONFLICT (key) DO UPDATE SET
                value_json = EXCLUDED.value_json,
                updated_at = EXCLUDED.updated_at
            """,
            ("llm_config", json.dumps(updated), _now_iso()),
        )
        conn.commit()
    finally:
        conn.close()
    return updated


def query_pluggable_llm(question: str, context_snapshot: dict[str, Any]) -> tuple[str | None, str]:
    """
    Calls a configured open-source / OpenAI-compatible LLM (Ollama, vLLM, or custom endpoint).
    Returns (answer_or_none, provider_used). Falls back cleanly to deterministic engine if unavailable.
    """
    cfg = get_llm_config()
    provider = cfg.get("provider", "deterministic")
    if provider == "deterministic":
        return None, "deterministic_rft_engine"

    base_url = cfg.get("base_url", "http://localhost:11434/v1").rstrip("/")
    model = cfg.get("model", "qwen2.5:7b")
    api_key = os.environ.get("TEXRFT_LLM_API_KEY", "ollama-local")

    system_prompt = (
        "You are TexRFT AI, an on-ground textile and garment Right-First-Time (RFT) plant engineer. "
        "Answer concisely using only the provided live mill telemetry JSON. Cite batch IDs, style codes, "
        "Delta E, 4-point scores, DHU %, and actionable floor steps."
    )
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": f"Live Mill Telemetry:\n{json.dumps(context_snapshot)}\n\nQuestion: {question}",
                },
            ],
        }
    ).encode("utf-8")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }
    try:
        req = urllib.request.Request(
            f"{base_url}/chat/completions", data=body, headers=headers, method="POST"
        )
        with urllib.request.urlopen(req, timeout=int(cfg.get("timeout_sec", 12))) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            text = data["choices"][0]["message"]["content"].strip()
            return text, f"llm_grounded"
    except Exception:
        return None, "deterministic_rft_engine"
