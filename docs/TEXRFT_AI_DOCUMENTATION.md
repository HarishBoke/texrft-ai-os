# TexRFT AI OS — Complete Platform, Machine Telemetry & Data Engineering Documentation

**Live Application:** https://texrft-ai-os.onrender.com  
**Interactive Docs Portal (Web & Mobile PWA):** https://texrft-ai-os.onrender.com/docs  
**Source Repository:** https://github.com/HarishBoke/texrft-ai-os  

---

## 1. Architecture & Zero Lock-In Stack

TexRFT AI OS is a 100% independent, open-source Right-First-Time (RFT) operating system for textile mills and garment factories.

| Layer | Technology | Capabilities |
| :--- | :--- | :--- |
| **Web & Mobile PWA** | React 19, TypeScript, Vite 6 (`React.lazy`), Tailwind CSS v4, Recharts | Installable PWA (`manifest.webmanifest` + `/sw.js`), thumb-zone mobile bottom bar, WCAG 2.1 AA focus & contrast, `⌘K` Command Palette |
| **Backend API & Streaming** | Python 3.12, FastAPI, Uvicorn, WebSockets, APScheduler | REST API, `WS /ws/telemetry`, native MCP JSON-RPC 2.0 (`/mcp`), JWT + bcrypt 5-role RBAC, immutable `audit_logs`, Prometheus `/metrics` |
| **Data Engineering** | SQLite (dev) / PostgreSQL + TimescaleDB (prod), dbt SQL, NDJSON | Bronze → Silver → Gold streaming pipeline, 15-minute shift KPI aggregates (`gold_rft_shift_kpis.sql`), DuckDB/Iceberg/Snowflake export |
| **AI & Agents** | Pluggable Open-Source LLM (Ollama / vLLM / OpenAI-compat / Deterministic) | 16 native MCP tools, 6 executable RFT AI Skills, 10-Connector Catalog |

---

## 2. Real-Time Machine Connectivity (PLC / OPC-UA / Modbus / MQTT)

| Machine / Sensor | Protocol | MQTT Topic / Endpoint | Real-Time Anomaly Gate |
| :--- | :--- | :--- | :--- |
| **Thies / Fong's / Sedomat Dye Jet** | OPC-UA / Modbus TCP → MQTT | `texrft/mill/dye/JET-01` | Flags ΔE > 0.85 or bath pH outside 10.0–11.4 |
| **Brückner 8-Chamber Stenter** | Modbus TCP → MQTT | `texrft/mill/finish/STENTER-01` | Flags overheat > 195 °C or moisture > 7.5% |
| **Picanol OmniPlus Air-Jet Loom** | OPC-UA → MQTT | `texrft/mill/weave/LOOM-14` | Flags warp stops > 2.2/hr |
| **Datacolor / X-Rite Spectro** | File Watcher (`.qtx` / `.csv`) | `POST /api/v1/dyeing/upload-spectro` | Flags D65/TL84/CWF metamerism & computes recipe correction |
| **4-Point AI Vision Frame** | RTSP → ONNX Edge Agent | `texrft/mill/qc/VISION-04` | Auto-holds fabric roll above 24 pts / 100 sq yd |
| **Hot-Air Seam-Tape Line** | MQTT / RS-485 Bridge | `texrft/mill/sew/SEAM-02` | Flags bond strength drop < 28 N |

### Start the Standalone Mill MQTT Stream Worker
```bash
pip install paho-mqtt requests
export MQTT_BROKER_HOST="192.168.10.50"
export MQTT_TOPIC="texrft/mill/+/+"
export TEXRFT_API_URL="https://texrft-ai-os.onrender.com"
export TEXRFT_API_KEY="texrft_live_demo_rft_key_2026"
python3 data_engineering/mqtt_stream_worker.py
```

---

## 3. Bronze → Silver → Gold Data Engineering Pipeline

1. **Bronze (Raw Stream):** Every OPC-UA, Modbus, Spectrophotometer, and Vision frame is ingested into `machine_telemetry` (`backend/telemetry_stream.py`) and persisted in PostgreSQL/TimescaleDB hypertables (`backend/migrations/001_postgres_timescale.sql`).
2. **Silver (Anomaly & Genealogy Gate):** Real-time rolling threshold checks flag deviations, dispatch WhatsApp/Telegram/SMTP/Webhook alerts (`backend/alerting.py`), and link defects to Yarn Lot → Dye Batch → Roll → Carton genealogy (`backend/floor_sme.py`).
3. **Gold (Shift RFT KPIs & ML Features):** `data_engineering/dbt_models/gold_rft_shift_kpis.sql` materializes 15-minute shift KPIs, while `GET /api/v1/telemetry/export.ndjson` feeds DuckDB, Apache Iceberg, Snowflake, or BigQuery directly.

---

## 4. REST API & 16 Native MCP Tools

- **REST Base URL:** `https://texrft-ai-os.onrender.com/api/v1`
- **WebSocket Stream:** `wss://texrft-ai-os.onrender.com/ws/telemetry`
- **Native MCP JSON-RPC 2.0:** `POST https://texrft-ai-os.onrender.com/mcp` with header `X-API-Key`

```bash
curl -X POST "https://texrft-ai-os.onrender.com/mcp" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: texrft_live_demo_rft_key_2026" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

---

## 5. Mobile PWA Install & Self-Hosting

- **iPhone / iPad:** Open `https://texrft-ai-os.onrender.com` in Safari → **Share** → **Add to Home Screen**.
- **Android / Chrome:** Open the URL and tap **Install App** for full-screen standalone mode with offline app-shell caching (`/sw.js`) and offline 7-piece inline QC queueing.
- **Self-Hosting:**
  ```bash
  git clone https://github.com/HarishBoke/texrft-ai-os.git
  cd texrft-ai-os
  docker compose -f docker-compose.prod.yml up -d --build
  ```
- **Render Autoscaling Blueprint:** `render.yaml` deploys the web service (1–4 autoscaled instances) and managed PostgreSQL automatically on every push to `main`.
