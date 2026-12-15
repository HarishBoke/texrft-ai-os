# Architecture & Design — TexRFT AI

## 1. System Overview
**TexRFT AI** is an AI-powered **Right First Time (RFT) Textile & Garment Manufacturing Operating System**, inspired by the Tapti Yarn & Rainwear operational dashboard and purposefully re-engineered around zero-rework, first-pass quality across the full textile-to-garment value chain.

### Technology Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts (data visualization), Lucide React (icons)
- **Backend**: Python 3.12, FastAPI, Pydantic v2, Uvicorn, SQLite (`backend/data/texrft.db`)
- **AI & Integration Layer**:
  - **REST API** (`/api/v1/*`) with OpenAPI 3.1 interactive docs (`/api/docs`)
  - **Native Model Context Protocol (MCP) Server**:
    - Streamable HTTP JSON-RPC 2.0 endpoint at `POST /mcp` (and discovery `GET /mcp/info`)
    - Standalone stdio transport at `backend/mcp_stdio.py` for Claude Desktop, Cursor, and external MCP clients
    - Exposes 8 domain MCP Tools, 4 MCP Resources, and 3 MCP Prompts
  - **Ask TexRFT AI Copilot**: Tool-augmented backend copilot that executes live factory queries, Kubelka-Munk + ML shade corrections, defect Pareto diagnostics, and TNA re-plans (with optional OpenAI synthesis when `OPENAI_API_KEY` is present, plus deterministic grounded reasoning fallback)

### Project Structure
```
/home/ubuntu/rfttextile/
├── architecture.md
├── requirements.md
├── app.config.ts
├── Dockerfile
├── backend/
│   ├── __init__.py
│   ├── main.py              # FastAPI app, REST routes, MCP mount, SPA static serving
│   ├── db.py                # SQLite persistence & rich Indian textile/garment seed data
│   ├── models.py            # Pydantic v2 schemas for RFT, dyeing, vision, floor, TNA, MCP
│   ├── rft_engine.py        # Kubelka-Munk shade math, Delta E CIELAB, AQL 2.5 predictor, AI agents
│   ├── mcp_server.py        # Native MCP JSON-RPC 2.0 server (tools, resources, prompts)
│   ├── mcp_stdio.py         # Standalone stdio MCP entrypoint
│   ├── requirements.txt
│   └── tests/
│       └── test_api_mcp.py  # Automated pytest suite for REST API, RFT math, and MCP protocol
└── frontend/
    ├── package.json
    ├── index.html
    ├── public/
    │   └── manus-routes.json
    └── src/
        ├── App.tsx          # Shell, sidebar nav, top bar, live ticker, Ask TexRFT drawer
        ├── api/client.ts    # Typed FastAPI + MCP client
        ├── types.ts         # Shared TypeScript interfaces
        └── pages/
            ├── SeasonBoard.tsx       # Executive Season & RFT Command Board
            ├── DyeHouseRft.tsx       # Lab-to-Bulk Dyeing & Shade Matching (CIELAB Delta E)
            ├── VisionInspection.tsx  # 4-Point Vision AI Fabric & Yarn Inspection
            ├── ShopFloor.tsx         # Shop-Floor Efficiency & Inline DHU QC
            ├── TnaMaterials.tsx      # TNA 9-Milestone Calendar & Raw Material Cover
            ├── DispatchAql.tsx       # Production, Trims BOM & AQL 2.5 Dispatch Tracker
            ├── AiWorkforce.tsx       # 6 Named RFT AI Agents & Sign-off Guardrails
            └── ApiMcpHub.tsx         # Live REST API & MCP Protocol Playground
```

### Serving & Deployment
- **Unified Runtime (Port 3000)**: FastAPI serves `/health`, `/api/v1/*`, `/api/docs`, `/mcp`, `/manus-routes.json`, and the compiled React SPA (`frontend/dist`) on `0.0.0.0:${PORT:-3000}`.
- **Container Deployment**: Multi-stage `Dockerfile` builds `frontend/dist` with Node 22 + pnpm, then runs Python 3.12 + Uvicorn with SQLite storage and unauthenticated `/health` check.

---

## 2. Visual Design System (Inspired by Tapti Yarn & Rainwear Operational Clarity)

- **Design Movement**: **Precision Industrial Operationalism** — crisp Swiss-inspired factory telemetry adapted for Indian textile & garment mills, balancing executive density with calm, scannable whitespace.
- **Core Principles**:
  1. *Truth on one screen*: Lead every view with an actionable natural-language diagnostic headline before KPIs and charts.
  2. *Human-in-the-loop clarity*: Visually separate autonomous AI drafts from human owner sign-off decisions.
  3. *Color as signal, never decoration*: Neutral slate/porcelain surfaces let semantic emerald (RFT Pass / On-track), amber (Watch / Tight cover), and crimson (Rework / Overdue) pop instantly.
  4. *Tabular numerical precision*: Every meter, kg, Delta E, DHU %, and rupee figure aligns cleanly in `tabular-nums`.
- **Color Philosophy**:
  - Background canvas: Cool porcelain `#F6F8FB` with pure white `#FFFFFF` elevated cards and hairline `#E2E8F0` borders.
  - Primary Ink: Deep slate `#0F172A`, secondary `#475569`, muted `#64748B`.
  - **Signature Brand Color**: **Indigo Dyehouse Cobalt (`#1D4ED8`)** — evoking reactive indigo dye baths and industrial precision, paired with **Lab Teal (`#0D9488`)** for target baselines and spectral passes.
  - Semantic signals: Pass `#059669`, Warning `#D97706`, Critical `#DC2626`.
- **Layout Paradigm**: Compact icon-plus-label left rail (collapsible/responsive), persistent top operational bar with plant identity, live sync status, "Ask TexRFT" copilot trigger, and "Run RFT Agent" action, plus a pinned bottom live factory ticker. Asymmetric 2-column executive grids (8/4 split on Season Board) rather than rigid equal-box templates.
- **Signature Elements**:
  1. *Diagnostic Narrative Banner* at the top of key boards ("91.4% Plant RFT · 2 dye batches need corrective dosing before bulk release").
  2. *Inline Spectral Swatch & Delta E Badges* showing target vs actual CIELAB shade comparison directly inside dye-house tables.
  3. *Owner Sign-Off Queue Cards* with one-click Approve/Reject and explicit guardrail footer ("AI drafts recipes & POs; pricing and bulk releases wait for sign-off").
- **Interaction Philosophy**: Every alert leads to an immediate action (Apply Corrective Dose, Hold/Release Roll, Rebalance Line, Approve Sign-off, Run AI Agent, Execute MCP Tool) with instant state persistence in SQLite and live event logging to the Factory Pulse feed.
- **Animation**: Subtle 150ms cubic-bezier hover/active transitions, smooth progress bar fills, and a gentle live pulse dot on the telemetry indicator; zero gratuitous motion.
- **Typography System**: `Inter` for clean UI & executive headlines, `JetBrains Mono` for batch IDs, CIELAB L*a*b* coordinates, MCP JSON-RPC payloads, and tabular KPIs.
- **Brand Essence**: *Zero-rework AI operating system for textile and garment factories—turning lab-to-bulk dyeing, fabric inspection, and stitching into Right First Time output.* (Precise · Grounded · Decisive)
- **Brand Voice**: Direct, factory-floor fluent, zero hype.
  - Example 1: *"2 dye lots drifted past ΔE 1.0 — corrective dosing ready for sign-off."*
  - Example 2: *"AI predicts, drafts, and flags; your master dyer and owner hold the final release."*
- **Wordmark & Logo**: Geometric woven-loom emblem (interlocking cobalt warp & teal weft threads forming a crisp checkmark) paired with **TexRFT** in bold geometric sans and a subtle `AI` badge.
