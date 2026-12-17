-- TexRFT AI Production Schema Migration (PostgreSQL 16 + TimescaleDB)
-- Mirrors SQLite operational schema with ACID concurrency and time-series hypertables.

CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT UNIQUE NOT NULL,
    scopes_json JSONB NOT NULL,
    created_by TEXT NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_email TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lot_genealogy (
    id TEXT PRIMARY KEY,
    yarn_lot_id TEXT NOT NULL,
    yarn_supplier TEXT NOT NULL,
    greige_roll_id TEXT NOT NULL,
    dye_batch_id TEXT NOT NULL,
    fabric_roll_id TEXT NOT NULL,
    cut_lot_id TEXT NOT NULL,
    style_code TEXT NOT NULL,
    carton_batch TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    quarantine_reason TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_genealogy_yarn ON lot_genealogy (yarn_lot_id);
CREATE INDEX IF NOT EXISTS idx_genealogy_batch ON lot_genealogy (dye_batch_id);

CREATE TABLE IF NOT EXISTS dye_process_telemetry (
    logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    batch_id TEXT NOT NULL,
    machine_id TEXT NOT NULL,
    water_hardness_ppm DOUBLE PRECISION NOT NULL,
    tds_ppm DOUBLE PRECISION NOT NULL,
    bath_ph DOUBLE PRECISION NOT NULL,
    liquor_ratio DOUBLE PRECISION NOT NULL,
    steam_bar DOUBLE PRECISION NOT NULL,
    temp_peak_c DOUBLE PRECISION NOT NULL,
    gate_status TEXT NOT NULL,
    gate_notes TEXT NOT NULL
);

SELECT create_hypertable('dye_process_telemetry', 'logged_at', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS traffic_light_audits (
    id TEXT PRIMARY KEY,
    line_id TEXT NOT NULL,
    operator_name TEXT NOT NULL,
    operation_name TEXT NOT NULL,
    style_code TEXT NOT NULL,
    pieces_checked INTEGER NOT NULL DEFAULT 7,
    defects_found INTEGER NOT NULL DEFAULT 0,
    defect_notes TEXT NOT NULL DEFAULT '',
    light TEXT NOT NULL,
    action_required TEXT NOT NULL,
    audited_by TEXT NOT NULL,
    client_offline_id TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
