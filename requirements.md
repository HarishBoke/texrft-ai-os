# Product Requirements — TexRFT AI

## 1. Core Objective
Build an AI-driven **Right First Time (RFT) Textile & Garment Manufacturing Operating System** inspired by the reference dashboard (`Tapti Yarn & Rainwear · BuildOur AI`), using **React (TypeScript)** on the frontend, **Python FastAPI** on the backend, and full **REST API + Model Context Protocol (MCP)** support so AI agents and external tools can operate directly on factory quality and production data.

## 2. Functional Modules

### 2.1 Executive Season & RFT Command Board (`/`)
- Live Plant RFT % (overall first-pass yield), Rework Cost Saved (₹), Dye-House RFT %, Fabric 4-Point Pass %, and Line Efficiency %.
- Actionable diagnostic headline summarizing urgent RFT risks, overdue TNA milestones, and fabric shortages.
- TNA Calendar Gantt timeline showing style orders, milestones, overdue/slack badges, and quick "Mark Done" / "Re-plan" actions.
- Pieces Stitched vs Order Quantity chart + Stage-wise RFT breakdown.
- Live Factory Pulse event feed (AI agent actions, sensor alerts, team updates).
- Owner Sign-Off Queue (trims POs, corrective dye recipes, roll releases) with persistent Approve / Reject actions.
- Leaving This Week & Season Cut-offs cards + pinned live bottom ticker.

### 2.2 Lab-to-Bulk Dyeing & Shade Matching RFT (`/dyeing`)
- Track active and recent dye batches across jet/soft-flow dyeing machines with substrate, target shade, lab vs bulk CIELAB `L* a* b*`, `ΔE (CMC 2:1)`, real-time dye-bath `pH`, `Temperature (°C)`, `Conductivity (mS/cm)`, and `Liquor Ratio`.
- Interactive **Kubelka-Munk + ML Shade Correction Simulator**: select a batch or input target/actual spectral values and bath parameters to compute predicted ΔE, RFT pass probability, water/cost saved vs re-dye (3,200 L rework benchmark), and exact corrective dye/chemical dosing.
- One-click **Apply Corrective Dose / Release Batch** updating batch status in SQLite.

### 2.3 4-Point Vision AI Fabric & Yarn Inspection (`/vision`)
- Greige & finished fabric roll grading table using the ASTM D5430 **4-Point Inspection System** (points per 100 sq. yards, pass threshold ≤ 24 pts).
- Computer Vision defect breakdown: holes, slubs, oil stains, barre, color bleeding, shade drift, GSM/shrinkage variance.
- Interactive **Simulate Vision Scan** to inspect a new roll or log defects, plus one-click **Release to Cutting** or **Hold / Quarantine** decisions to stop defects before cutting.

### 2.4 Shop-Floor Efficiency & Inline DHU QC (`/floor`)
- Covers Yarn Texturising/Twisting, Circular Knitting, Stitching Lines, and Seam-Taping/Finishing.
- KPIs: Line Efficiency vs Target, Pieces Stitched Today, End-Line Rejection / DHU %, and Pieces in WIP.
- Charts: Efficiency by Line vs Target, WIP by Stage, 14-day Rejection / DHU trend against 2.5% target, and Defect Pareto (seam leakage, broken stitch, shade variation, label placement, measurement tolerance, stains).
- Interactive **Log Defect / Rejection** modal and one-click **AI Rebalance Line** action that moves operators and updates line efficiency.

### 2.5 TNA Calendar & Raw Material Cover (`/tna`)
- 9-milestone backward TNA schedule from buyer shelf dates (PO → Fabric Booked → Lab Dip RFT → Cutting → Stitching → Finishing → Inline/AQL QC → Packing → Dispatch).
- Raw material cover table (fabric in meters, yarn in kg, trims in pcs) comparing free stock & days of cover against supplier lead times, highlighting **Rush-Rework Risk** where late fabric forces compressed production.
- Interactive actions to advance milestones, run TNA re-plan, or draft shortage POs to the owner sign-off queue.

### 2.6 Production, Trims BOM & AQL 2.5 Dispatch Tracker (`/dispatch`)
- Style order pipeline from Cutting → Stitching → Finishing → Packing → Cartons → Buyer AQL 2.5 Inspection → LR & E-way Bill.
- **Predictive AQL 2.5 Pass Probability** computed from each style's dye RFT, 4-point roll grade, and inline DHU%.
- Trims BOM tab showing per-style trim consumption, 3% wastage, vendor quote comparison, and PO approval status.
- Actions to advance stage, book AQL inspection, or mark inspection passed / generate dispatch papers.

### 2.7 Autonomous AI Workforce (`/ai`)
- 6 Named RFT AI Agents with status, trigger schedule, capabilities, conservative hours & ₹/mo savings ranges, and live **Run Now** buttons that execute real backend analysis and append findings to Factory Pulse:
  1. *TexRFT Shade Predictor* (Dye-house ΔE & corrective dosing)
  2. *TexRFT 4-Point Vision Inspector* (Pre-cut fabric roll grading)
  3. *TexRFT Inline DHU Coach* (Hourly line efficiency & operator rebalancing)
  4. *TexRFT TNA & Material Watcher* (Milestone slips & fabric cover alerts)
  5. *TexRFT Costing & Tech-Pack Auditor* (BOM, shrinkage & marker RFT check)
  6. *TexRFT AQL Dispatch Gatekeeper* (Pre-inspection AQL 2.5 pass prediction)
- Explicit **Human-in-the-Loop Guardrails** panel (pricing, vendor POs, and bulk shade overrides require owner/master-dyer sign-off).

### 2.8 Ask TexRFT AI Copilot Drawer
- Accessible from the top bar on every page (`Ask TexRFT`).
- Answers natural-language questions about plant RFT, failing dye lots, high-DHU lines, fabric shortages, and AQL risks by querying live backend state and running RFT calculations.

### 2.9 REST API & Native MCP Server (`/api-mcp`)
- Interactive **API & MCP Playground** showing live OpenAPI endpoints, MCP server configuration JSON (for Claude Desktop / Cursor / Manus), browsable MCP Tools / Resources / Prompts, and a live JSON-RPC 2.0 executor where users can invoke any MCP tool and inspect the raw JSON-RPC request & response.

## 3. Non-Functional & Platform Constraints
- Serve `GET /health` (HTTP 200) and `GET /manus-routes.json` (HTTP 200 JSON).
- Persist all mutations in SQLite (`backend/data/texrft.db`) with clean initial seed data.
- Never send `X-Frame-Options: DENY/SAMEORIGIN` so embedded Preview works smoothly.
- Include automated `pytest` tests verifying core RFT math, REST CRUD/workflow endpoints, and MCP JSON-RPC protocol compliance.

## 4. General Availability (GA) Foundation
- **Independent JWT Auth & Factory RBAC**: Self-contained email/password sign-in (`bcrypt` + `PyJWT`, zero external platform lock-in) with 5 mill roles (`owner`, `master_dyer`, `qc_lead`, `floor_supervisor`, `merchandiser`).
- **Scoped MCP & API Keys**: Manage revocable Bearer API keys (`texrft_live_...`) for `POST /mcp` and external automation clients.
- **Immutable Compliance Audit Trail**: Record every sign-off, dye correction, roll decision, line rebalance, order creation, and API key action in `audit_logs` with actor, role, entity, and timestamp, plus CSV export.
- **Operational CRUD & CSV Export**: Create new Style Orders from the UI/API and export Style Orders, Dye Batches, Fabric Rolls, and Audit Logs as CSV.
- **Spectrophotometer Ingestion (Datacolor / X-Rite)**: Upload `.qtx` or `.csv` spectrophotometer exports to parse CIELAB `L* a* b*` readings and create/update live dye batches automatically.
- **Automated Shift Schedules**: Background `APScheduler` jobs (8:30 AM TNA Watcher, hourly Floor DHU Coach, Dye-House RFT summary) with live status and manual trigger controls.
