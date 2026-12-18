from __future__ import annotations

import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import psycopg2
    import psycopg2.extras
except ImportError:  # pragma: no cover
    psycopg2 = None  # type: ignore[assignment]

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "texrft.db"


def _use_postgres() -> bool:
    """Use PostgreSQL when DATABASE_URL is configured and TEXRFT_DB_PATH is not explicitly overriding to SQLite."""
    if os.environ.get("TEXRFT_DB_PATH"):
        return False
    url = os.environ.get("DATABASE_URL", "").strip()
    return url.startswith("postgres://") or url.startswith("postgresql://")


def get_db_engine() -> str:
    return "postgresql" if _use_postgres() else "sqlite"


def _translate_sql_for_pg(sql: str) -> str:
    """Translate SQLite DDL/placeholder syntax to PostgreSQL safely."""
    out = re.sub(
        r"\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b",
        "SERIAL PRIMARY KEY",
        sql,
        flags=re.IGNORECASE,
    )
    # Convert ? placeholders to %s outside single-quoted string literals
    res: list[str] = []
    in_quote = False
    i = 0
    while i < len(out):
        ch = out[i]
        if ch == "'":
            res.append(ch)
            if in_quote and i + 1 < len(out) and out[i + 1] == "'":
                res.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == "?" and not in_quote:
            res.append("%s")
        else:
            res.append(ch)
        i += 1
    return "".join(res)


class _PgCompatCursor:
    def __init__(self, raw_cur: Any):
        self._cur = raw_cur

    def execute(self, sql: str, params: Any = None) -> "_PgCompatCursor":
        pg_sql = _translate_sql_for_pg(sql)
        if params is None:
            self._cur.execute(pg_sql)
        else:
            self._cur.execute(pg_sql, params)
        return self

    def executemany(self, sql: str, seq_of_params: Any) -> "_PgCompatCursor":
        pg_sql = _translate_sql_for_pg(sql)
        self._cur.executemany(pg_sql, seq_of_params)
        return self

    def executescript(self, script: str) -> "_PgCompatCursor":
        for stmt in script.split(";"):
            cleaned = stmt.strip()
            if cleaned:
                self.execute(cleaned)
        return self

    def fetchone(self) -> Any:
        return self._cur.fetchone()

    def fetchall(self) -> list[Any]:
        return self._cur.fetchall()

    @property
    def rowcount(self) -> int:
        return self._cur.rowcount

    def close(self) -> None:
        self._cur.close()


class _PgCompatConnection:
    def __init__(self, raw_conn: Any):
        self._conn = raw_conn

    def cursor(self) -> _PgCompatCursor:
        return _PgCompatCursor(self._conn.cursor(cursor_factory=psycopg2.extras.DictCursor))

    def execute(self, sql: str, params: Any = None) -> _PgCompatCursor:
        cur = self.cursor()
        return cur.execute(sql, params)

    def executemany(self, sql: str, seq_of_params: Any) -> _PgCompatCursor:
        cur = self.cursor()
        return cur.executemany(sql, seq_of_params)

    def executescript(self, script: str) -> _PgCompatCursor:
        cur = self.cursor()
        return cur.executescript(script)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "_PgCompatConnection":
        return self

    def __exit__(self, exc_type: Any, _exc: Any, _tb: Any) -> None:
        if exc_type:
            self.rollback()
        else:
            self.commit()


def get_db_path() -> Path:
    env_path = os.environ.get("TEXRFT_DB_PATH")
    if env_path:
        return Path(env_path)
    return DEFAULT_DB_PATH


def get_conn() -> Any:
    if _use_postgres():
        if psycopg2 is None:
            raise RuntimeError("psycopg2-binary is required when DATABASE_URL is set")
        raw_url = os.environ["DATABASE_URL"].strip()
        if raw_url.startswith("postgres://"):
            raw_url = "postgresql://" + raw_url[len("postgres://") :]
        raw_conn = psycopg2.connect(raw_url)
        return _PgCompatConnection(raw_conn)
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS style_orders (
            id TEXT PRIMARY KEY,
            style_code TEXT NOT NULL,
            style_name TEXT NOT NULL,
            buyer TEXT NOT NULL,
            buyer_city TEXT NOT NULL,
            season TEXT NOT NULL,
            order_qty INTEGER NOT NULL,
            cut_qty INTEGER NOT NULL,
            stitched_qty INTEGER NOT NULL,
            finished_qty INTEGER NOT NULL,
            packed_qty INTEGER NOT NULL,
            cartons_packed INTEGER NOT NULL,
            cartons_total INTEGER NOT NULL,
            pcs_per_carton INTEGER NOT NULL,
            ex_factory_date TEXT NOT NULL,
            days_to_dispatch INTEGER NOT NULL,
            next_milestone TEXT NOT NULL,
            milestone_delay_days INTEGER NOT NULL DEFAULT 0,
            slack_days INTEGER NOT NULL DEFAULT 0,
            dye_rft_score REAL NOT NULL,
            fabric_4pt_score REAL NOT NULL,
            inline_dhu REAL NOT NULL,
            aql_status TEXT NOT NULL,
            lr_eway TEXT NOT NULL,
            order_value_inr INTEGER NOT NULL,
            milestones_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS dye_batches (
            id TEXT PRIMARY KEY,
            style_code TEXT NOT NULL,
            machine TEXT NOT NULL,
            substrate TEXT NOT NULL,
            dye_class TEXT NOT NULL,
            shade_name TEXT NOT NULL,
            target_hex TEXT NOT NULL,
            actual_hex TEXT NOT NULL,
            target_l REAL NOT NULL,
            target_a REAL NOT NULL,
            target_b REAL NOT NULL,
            actual_l REAL NOT NULL,
            actual_a REAL NOT NULL,
            actual_b REAL NOT NULL,
            delta_e REAL NOT NULL,
            bath_ph REAL NOT NULL,
            bath_temp_c REAL NOT NULL,
            conductivity_ms REAL NOT NULL,
            liquor_ratio REAL NOT NULL,
            batch_weight_kg REAL NOT NULL,
            rft_status TEXT NOT NULL,
            correction_applied INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fabric_rolls (
            id TEXT PRIMARY KEY,
            roll_code TEXT NOT NULL,
            style_code TEXT NOT NULL,
            fabric_name TEXT NOT NULL,
            supplier TEXT NOT NULL,
            length_yd REAL NOT NULL,
            width_in REAL NOT NULL,
            gsm_target REAL NOT NULL,
            gsm_actual REAL NOT NULL,
            shrinkage_pct REAL NOT NULL,
            points_per_100_sqyd REAL NOT NULL,
            grade TEXT NOT NULL,
            defects_json TEXT NOT NULL,
            decision TEXT NOT NULL,
            scanned_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS floor_lines (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            kind TEXT NOT NULL,
            supervisor TEXT NOT NULL,
            operators INTEGER NOT NULL,
            running_style TEXT NOT NULL,
            efficiency_pct REAL NOT NULL,
            target_pct REAL NOT NULL,
            dhu_pct REAL NOT NULL,
            pieces_today INTEGER NOT NULL,
            status TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS defect_pareto (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            defect_type TEXT UNIQUE NOT NULL,
            count INTEGER NOT NULL,
            stage TEXT NOT NULL,
            ai_root_cause TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS raw_materials (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            unit TEXT NOT NULL,
            free_stock REAL NOT NULL,
            allocated_stock REAL NOT NULL,
            days_of_cover REAL NOT NULL,
            lead_time_days INTEGER NOT NULL,
            impacted_styles TEXT NOT NULL,
            supplier TEXT NOT NULL,
            rush_rework_risk TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS trims_bom (
            id TEXT PRIMARY KEY,
            style_code TEXT NOT NULL,
            trim_name TEXT NOT NULL,
            per_piece_qty REAL NOT NULL,
            wastage_pct REAL NOT NULL,
            total_required INTEGER NOT NULL,
            preferred_vendor TEXT NOT NULL,
            rate_inr REAL NOT NULL,
            lead_time_days INTEGER NOT NULL,
            lot_match_status TEXT NOT NULL,
            po_status TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS approvals (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            vendor_or_unit TEXT NOT NULL,
            detail TEXT NOT NULL,
            amount_inr INTEGER NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_agents (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            trigger_desc TEXT NOT NULL,
            capabilities_json TEXT NOT NULL,
            hours_saved_range TEXT NOT NULL,
            inr_saved_range TEXT NOT NULL,
            status TEXT NOT NULL,
            last_run_at TEXT NOT NULL,
            last_summary TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS factory_pulse (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            message TEXT NOT NULL,
            actor TEXT NOT NULL,
            severity TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS api_keys (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            key_prefix TEXT NOT NULL,
            key_hash TEXT UNIQUE NOT NULL,
            scopes_json TEXT NOT NULL,
            created_by TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_email TEXT NOT NULL,
            actor_name TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            detail TEXT NOT NULL,
            created_at TEXT NOT NULL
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
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lab_dips (
            id TEXT PRIMARY KEY,
            style_code TEXT NOT NULL,
            shade_name TEXT NOT NULL,
            buyer TEXT NOT NULL,
            option_code TEXT NOT NULL,
            delta_e_d65 REAL NOT NULL,
            delta_e_tl84 REAL NOT NULL,
            delta_e_cwf REAL NOT NULL,
            metamerism_index REAL NOT NULL,
            metamerism_flag INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'submitted',
            bulk_recipe_locked INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS dye_process_logs (
            id TEXT PRIMARY KEY,
            batch_id TEXT NOT NULL,
            water_hardness_ppm REAL NOT NULL,
            tds_ppm REAL NOT NULL,
            bath_ph REAL NOT NULL,
            liquor_ratio REAL NOT NULL,
            steam_bar REAL NOT NULL,
            temp_peak_c REAL NOT NULL,
            gate_status TEXT NOT NULL,
            gate_notes TEXT NOT NULL,
            logged_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fabric_release_gates (
            id TEXT PRIMARY KEY,
            roll_code TEXT NOT NULL,
            style_code TEXT NOT NULL,
            delta_e_left_center REAL NOT NULL,
            delta_e_right_center REAL NOT NULL,
            shade_band TEXT NOT NULL,
            warp_shrinkage_pct REAL NOT NULL,
            weft_shrinkage_pct REAL NOT NULL,
            gsm_target REAL NOT NULL,
            gsm_actual REAL NOT NULL,
            marker_synced INTEGER NOT NULL DEFAULT 0,
            cut_release_status TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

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
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS compliance_tests (
            id TEXT PRIMARY KEY,
            style_code TEXT NOT NULL,
            standard TEXT NOT NULL,
            category TEXT NOT NULL,
            measured_value TEXT NOT NULL,
            spec_limit TEXT NOT NULL,
            result TEXT NOT NULL,
            lab_name TEXT NOT NULL,
            tested_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS platform_settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS alert_channels (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            channel_type TEXT NOT NULL,
            target TEXT NOT NULL,
            min_severity TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS alert_dispatches (
            id TEXT PRIMARY KEY,
            channel_id TEXT NOT NULL,
            channel_name TEXT NOT NULL,
            channel_type TEXT NOT NULL,
            event_type TEXT NOT NULL,
            severity TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS machine_telemetry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            machine_id TEXT NOT NULL,
            machine_name TEXT NOT NULL,
            machine_type TEXT NOT NULL,
            protocol TEXT NOT NULL,
            metrics_json TEXT NOT NULL,
            anomaly_flag INTEGER NOT NULL DEFAULT 0,
            anomaly_reason TEXT NOT NULL DEFAULT '',
            recorded_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS organizations (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            account_type TEXT NOT NULL DEFAULT 'organization',
            plan_tier TEXT NOT NULL DEFAULT 'starter_free',
            credits_balance INTEGER NOT NULL DEFAULT 100,
            monthly_credit_limit INTEGER NOT NULL DEFAULT 100,
            owner_email TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_org_map (
            user_email TEXT PRIMARY KEY,
            org_id TEXT NOT NULL,
            account_type TEXT NOT NULL DEFAULT 'organization',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS credit_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            org_id TEXT NOT NULL,
            user_email TEXT NOT NULL,
            delta_credits INTEGER NOT NULL,
            balance_after INTEGER NOT NULL,
            reason TEXT NOT NULL,
            provider TEXT NOT NULL DEFAULT 'system',
            reference_id TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_tokens (
            token_hash TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            full_name TEXT NOT NULL DEFAULT '',
            role TEXT NOT NULL DEFAULT 'floor_supervisor',
            purpose TEXT NOT NULL,
            invited_by TEXT NOT NULL DEFAULT '',
            expires_at TEXT NOT NULL,
            used_at TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        """
    )

    cur.execute("SELECT COUNT(*) FROM style_orders")
    if cur.fetchone()[0] == 0:
        _seed_data(conn)

    cur.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        _seed_auth(conn)

    cur.execute("SELECT COUNT(*) FROM lot_genealogy")
    if cur.fetchone()[0] == 0:
        _seed_floor_sme(conn)

    cur.execute("SELECT COUNT(*) FROM alert_channels")
    if cur.fetchone()[0] == 0:
        _seed_platform(conn)

    cur.execute("SELECT COUNT(*) FROM organizations")
    if cur.fetchone()[0] == 0:
        _seed_saas(conn)

    conn.commit()
    conn.close()


def _seed_saas(conn: Any) -> None:
    now = _now_iso()
    conn.execute(
        "INSERT INTO organizations VALUES (?,?,?,?,?,?,?,?)",
        ("ORG-TAPTI", "Tapti Precision Textiles & Garments", "organization", "mill_pro", 2500, 2500, "jignesh@taptitextiles.in", now),
    )
    demo_emails = [
        "jignesh@taptitextiles.in",
        "meera@taptitextiles.in",
        "kiran@taptitextiles.in",
        "keval@taptitextiles.in",
        "priya@taptitextiles.in",
    ]
    for em in demo_emails:
        conn.execute(
            "INSERT INTO user_org_map VALUES (?,?,?,?)",
            (em, "ORG-TAPTI", "organization", now),
        )
    conn.execute(
        "INSERT INTO credit_ledger (org_id, user_email, delta_credits, balance_after, reason, provider, reference_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
        ("ORG-TAPTI", "jignesh@taptitextiles.in", 2500, 2500, "Mill Pro initial monthly credit grant", "system", "INIT-TAPTI", now),
    )


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _seed_data(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()

    style_orders = [
        (
            "TR-2611", "RP-14", "RP-14 Ripstop Poncho", "Mazhai Retail", "Chennai", "NE Monsoon",
            6400, 6400, 6400, 6400, 4090, 81, 128, 50, "20 Dec", 5, "Packing", 0, 3,
            96.4, 94.0, 1.8, "Booked 16 Dec", "Pending truck", 2020000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "done"},
                {"name": "Stitching", "status": "done"}, {"name": "Finishing", "status": "done"},
                {"name": "QC", "status": "done"}, {"name": "Packing", "status": "active"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2612", "KC-08", "KC-08 Kids Cape Raincoat", "Chinnu Kids Stores", "Coimbatore", "NE Monsoon",
            4800, 4800, 4800, 3195, 0, 0, 80, 60, "22 Dec", 7, "Finishing", 4, -1,
            92.0, 91.5, 2.9, "Not due", "-", 1440000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "done"},
                {"name": "Stitching", "status": "done"}, {"name": "Finishing", "status": "overdue"},
                {"name": "QC", "status": "pending"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2614", "RS-22", "RS-22 Rider Rain Suit", "Vaigai Riders Gear", "Madurai", "NE Monsoon",
            3200, 3200, 3200, 3200, 0, 0, 160, 20, "21 Dec", 6, "QC", 2, 1,
            88.5, 93.0, 3.1, "Not booked", "-", 2370000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "done"},
                {"name": "Stitching", "status": "done"}, {"name": "Finishing", "status": "done"},
                {"name": "QC", "status": "overdue"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2615", "LT-05", "LT-05 Long Trench Raincoat", "Kayal Fashions", "Kochi", "NE Monsoon",
            2600, 2600, 2600, 1145, 0, 0, 109, 24, "02 Jan", 18, "Finishing", 0, 4,
            95.2, 95.8, 1.9, "Not due", "-", 1690000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "done"},
                {"name": "Stitching", "status": "done"}, {"name": "Finishing", "status": "active"},
                {"name": "QC", "status": "pending"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2617", "WC-31", "WC-31 Packable Windcheater", "Northpeak Outfitters", "Delhi", "Winter Drop",
            5500, 2238, 0, 0, 0, 0, 138, 40, "20 Jan", 36, "Cutting", 0, 3,
            94.1, 89.2, 1.5, "Not due", "-", 2915000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "active"},
                {"name": "Stitching", "status": "pending"}, {"name": "Finishing", "status": "pending"},
                {"name": "QC", "status": "pending"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2618", "WC-27", "WC-27 Hooded Windcheater", "Shivalik Trail Sports", "Chandigarh", "Winter Drop",
            4200, 1815, 0, 0, 0, 0, 140, 30, "20 Jan", 36, "Cutting", 0, 3,
            96.0, 95.0, 1.4, "Not due", "-", 2310000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "active"},
                {"name": "Stitching", "status": "pending"}, {"name": "Finishing", "status": "pending"},
                {"name": "QC", "status": "pending"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2620", "SW-12", "SW-12 School Windcheater", "Satluj Uniform House", "Ludhiana", "Winter Drop",
            7800, 0, 0, 0, 0, 0, 260, 30, "28 Jan", 44, "Fabric Booked", 7, -6,
            84.0, 92.0, 2.0, "Not due", "-", 3510000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "overdue"},
                {"name": "Lab Dip RFT", "status": "pending"}, {"name": "Cutting", "status": "pending"},
                {"name": "Stitching", "status": "pending"}, {"name": "Finishing", "status": "pending"},
                {"name": "QC", "status": "pending"}, {"name": "Packing", "status": "pending"},
                {"name": "Dispatch", "status": "pending"},
            ]),
        ),
        (
            "TR-2608", "PC-02", "PC-02 Pocket Poncho", "Konkan Coast Stores", "Ratnagiri", "NE Monsoon",
            3600, 3600, 3600, 3600, 3600, 60, 60, 60, "13 Dec", 0, "Dispatched", 0, 2,
            97.5, 96.4, 1.2, "Passed", "LR TRW-58190 · EWB 2410 8836 5172", 820000,
            json.dumps([
                {"name": "PO", "status": "done"}, {"name": "Fabric", "status": "done"},
                {"name": "Lab Dip RFT", "status": "done"}, {"name": "Cutting", "status": "done"},
                {"name": "Stitching", "status": "done"}, {"name": "Finishing", "status": "done"},
                {"name": "QC", "status": "done"}, {"name": "Packing", "status": "done"},
                {"name": "Dispatch", "status": "done"},
            ]),
        ),
    ]
    cur.executemany(
        """
        INSERT INTO style_orders VALUES (
            ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
        )
        """,
        style_orders,
    )

    dye_batches = [
        (
            "DB-4091", "SW-12", "Soft-Flow Jet J-02", "Poly-Cotton 65/35 Fleece", "Reactive + Disperse",
            "School Navy 19-4024", "#1B2A4A", "#24375E",
            22.4, 2.1, -18.6, 24.1, 2.8, -17.1, 1.72,
            10.2, 62.5, 48.2, 8.2, 520.0, "CORRECTIVE_DOSE", 0, "10m ago"
        ),
        (
            "DB-4092", "RS-22", "HTHP Jet J-04", "Nylon 210T Ripstop PU", "Acid Milling",
            "Storm Slate 18-4011", "#475569", "#556173",
            36.8, -1.2, -5.4, 38.4, -0.4, -4.2, 1.48,
            5.9, 98.2, 31.4, 7.6, 380.0, "CORRECTIVE_DOSE", 0, "24m ago"
        ),
        (
            "DB-4093", "RP-14", "Soft-Flow Jet J-01", "Polyester 190T Ripstop", "Disperse HTHP",
            "Monsoon Teal 17-4919", "#0F766E", "#107970",
            44.2, -26.5, -4.1, 44.5, -26.1, -4.3, 0.48,
            4.8, 130.0, 22.1, 6.5, 610.0, "PASS", 1, "1h ago"
        ),
        (
            "DB-4094", "WC-31", "Airflow Dyeing AF-01", "Micro-Peach Polyester", "Disperse",
            "Alpine Olive 18-0422", "#4B5320", "#4D5523",
            34.1, -6.4, 21.8, 34.4, -6.1, 22.1, 0.51,
            4.7, 129.5, 19.8, 5.2, 490.0, "PASS", 1, "2h ago"
        ),
        (
            "DB-4095", "KC-08", "Soft-Flow Jet J-03", "PVC-Free Pongee 240T", "Disperse",
            "Sunburst Yellow 13-0858", "#EAB308", "#E5B00D",
            76.5, 6.2, 74.0, 76.1, 5.9, 73.4, 0.72,
            4.9, 128.8, 21.0, 6.8, 340.0, "PASS", 1, "3h ago"
        ),
        (
            "DB-4096", "LT-05", "HTHP Jet J-05", "Cotton-Nylon Gabardine", "Reactive + Acid",
            "Kochi Khaki 15-1116", "#A89F91", "#A69D8E",
            65.2, 1.8, 9.4, 64.9, 1.7, 9.1, 0.44,
            10.8, 60.2, 44.5, 7.8, 410.0, "PASS", 1, "4h ago"
        ),
    ]
    cur.executemany(
        "INSERT INTO dye_batches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        dye_batches,
    )

    fabric_rolls = [
        (
            "FR-901", "RL-26-8841", "WC-31", "Micro-Peach 115 GSM", "Pandesara Weavers",
            145.0, 58.0, 115.0, 114.2, 1.4, 14.2, "A - Pass",
            json.dumps({"holes": 0, "slubs": 2, "oil_stains": 1, "barre": 0, "shade_drift": 0}),
            "Released", "18m ago"
        ),
        (
            "FR-902", "RL-26-8842", "SW-12", "Poly-Cotton Fleece 240 GSM", "Bhiwandi Knits",
            120.0, 60.0, 240.0, 232.0, 3.8, 31.5, "C - Reject",
            json.dumps({"holes": 2, "slubs": 4, "oil_stains": 2, "barre": 2, "shade_drift": 1}),
            "Quarantined", "35m ago"
        ),
        (
            "FR-903", "RL-26-8843", "RS-22", "Nylon 210T Ripstop PU", "Surat TechTextiles",
            160.0, 58.0, 130.0, 129.6, 0.9, 11.4, "A - Pass",
            json.dumps({"holes": 0, "slubs": 1, "oil_stains": 1, "barre": 0, "shade_drift": 0}),
            "Released", "1h ago"
        ),
        (
            "FR-904", "RL-26-8844", "KC-08", "Pongee 240T Waterproof", "Sachin Coating Mills",
            135.0, 58.0, 105.0, 106.1, 1.2, 26.8, "B - Review",
            json.dumps({"holes": 1, "slubs": 2, "oil_stains": 3, "barre": 0, "shade_drift": 1}),
            "Hold for Review", "1h ago"
        ),
        (
            "FR-905", "RL-26-8845", "RP-14", "Polyester 190T Ripstop", "Surat TechTextiles",
            180.0, 58.0, 98.0, 98.4, 0.8, 8.6, "A - Pass",
            json.dumps({"holes": 0, "slubs": 1, "oil_stains": 0, "barre": 0, "shade_drift": 0}),
            "Released", "2h ago"
        ),
    ]
    cur.executemany(
        "INSERT INTO fabric_rolls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        fabric_rolls,
    )

    floor_lines = [
        ("L-TX1", "Texturising TX-1", "Yarn", "Ronak Thakkar", 6, "Viscose 30s for weavers", 93.0, 90.0, 1.1, 640, "Running"),
        ("L-TW2", "Twisting TW-2", "Yarn", "Bhavna Modi", 5, "PV 2/40s for weavers", 94.0, 90.0, 1.0, 580, "Running"),
        ("L-K1", "Circular Knitting K-1", "Knit", "Chirag Patel", 8, "Fleece lining for SW-12", 76.0, 86.0, 1.9, 410, "Below target"),
        ("L-K2", "Circular Knitting K-2", "Knit", "Viral Joshi", 8, "Mesh lining for WC-27", 86.0, 86.0, 0.8, 520, "Running"),
        ("L-S1", "Stitching Line 1", "Stitch", "Foram Desai", 26, "RP-14 Ripstop Poncho", 84.0, 86.0, 2.1, 538, "Running"),
        ("L-S2", "Stitching Line 2", "Stitch", "Keval Shah", 24, "RS-22 Rider Rain Suit", 72.0, 86.0, 3.1, 520, "Below target"),
        ("L-S3", "Stitching Line 3", "Stitch", "Ronak Thakkar", 22, "KC-08 Kids Cape", 78.0, 84.0, 2.4, 719, "Running"),
        ("L-F1", "Seam-Taping & Finishing", "Finish", "Bhavna Modi", 14, "RP-14 + RS-22 Taping", 80.0, 85.0, 3.6, 521, "Below target"),
    ]
    cur.executemany("INSERT INTO floor_lines VALUES (?,?,?,?,?,?,?,?,?,?,?)", floor_lines)

    defect_pareto = [
        ("Seam leakage (tape lift)", 142, "Finishing", "Hot-air nozzle temp drifted -14°C on Taping Head #3; calibrate to 410°C"),
        ("Broken or skipped stitch", 96, "Stitching", "Needle #14 overheating on PU-coated nylon; switch to Teflon-coated #12"),
        ("Label placement off", 51, "Stitching", "Missing laser alignment guide on Line 2 collar station"),
        ("Shade variation (lot mix)", 38, "Dyeing/Cutting", "Unsegregated dye-lot rolls from DB-4091 mixed on lay table"),
        ("Zip puller jam", 27, "Trims/Stitching", "Burr on Sarthi #5 slider batch; enforce incoming trim AQL check"),
        ("Measurement out of tolerance", 22, "Cutting", "Shrinkage factor 3.8% on fleece roll RL-26-8842 not compensated in marker"),
        ("Oil or dirt stain", 15, "Knitting/Stitching", "Over-oiled needle bar on Circular Knitting K-1"),
    ]
    cur.executemany(
        "INSERT INTO defect_pareto (defect_type, count, stage, ai_root_cause) VALUES (?,?,?,?)",
        defect_pareto,
    )

    raw_materials = [
        ("RM-01", "Micro-Peach 115 GSM (Olive)", "Fabric", "m", 2150.0, 4800.0, 5.4, 12, "WC-31", "Pandesara Weavers", "High"),
        ("RM-02", "Poly-Cotton Fleece 240 GSM (Navy)", "Fabric", "m", 1420.0, 6200.0, 4.1, 14, "SW-12", "Bhiwandi Knits", "Critical"),
        ("RM-03", "Nylon 210T Ripstop PU (Slate)", "Fabric", "m", 6800.0, 3900.0, 16.5, 10, "RS-22", "Surat TechTextiles", "Low"),
        ("RM-04", "PV 2/40s Core Yarn", "Yarn", "kg", 980.0, 640.0, 14.0, 7, "SW-12, WC-27", "Tapti Spinning", "Low"),
        ("RM-05", "Hot-Melt Seam Tape 20mm PU", "Trims", "m", 9800.0, 11200.0, 8.2, 9, "RP-14, RS-22", "Sealwell Tapes", "Medium"),
        ("RM-06", "Nylon Zip #5 55cm School Navy", "Trims", "pcs", 1200.0, 8040.0, 3.0, 11, "SW-12", "Sarthi Zip Fasteners", "High"),
    ]
    cur.executemany("INSERT INTO raw_materials VALUES (?,?,?,?,?,?,?,?,?,?,?)", raw_materials)

    trims_bom = [
        ("BOM-1", "SW-12", "Nylon Zip #5, 55 cm School Navy", 1.0, 3.0, 8040, "Sarthi Zip Fasteners", 11.13, 11, "Pending Shade Match", "Awaiting Sign-off"),
        ("BOM-2", "SW-12", "Poly Bag 14x20 in, Printed", 1.0, 3.0, 8040, "Rangoli Polypack", 1.45, 5, "Verified", "Awaiting Sign-off"),
        ("BOM-3", "RS-22", "Hot-Melt Seam Tape 20mm Clear", 4.2, 4.0, 13978, "Sealwell Tapes", 2.85, 9, "Adhesion RFT Passed", "Dispatched"),
        ("BOM-4", "RP-14", "Snap Button 15mm Matte Teal", 6.0, 3.0, 39552, "Navkar Buttons", 0.92, 6, "Shade Matched", "In Stock"),
        ("BOM-5", "WC-31", "Drawcord Elastic 3mm + Stopper", 1.4, 3.0, 7931, "Aarav Narrow Fabrics", 3.40, 8, "Verified", "PO Issued"),
    ]
    cur.executemany("INSERT INTO trims_bom VALUES (?,?,?,?,?,?,?,?,?,?,?)", trims_bom)

    approvals = [
        (
            "APP-01", "Corrective Dye Dose · DB-4091 (School Navy)", "Dye RFT",
            "Soft-Flow Jet J-02 · SW-12",
            "ΔE 1.72 → 0.54 predicted. Add Reactive Navy 0.14% owf + Soda Ash 0.8 g/L. Saves 3,200 L water & ₹18,400 rework.",
            18400, "pending", "10m ago"
        ),
        (
            "APP-02", "Nylon zip #5, 55 cm School Navy", "Trims PO",
            "Sarthi Zip Fasteners · 8,040 pcs for SW-12",
            "Lowest quote with 98% on-time delivery & DTM shade match certificate.",
            89485, "pending", "42m ago"
        ),
        (
            "APP-03", "Quarantine Replacement · Roll RL-26-8842", "Vision QC",
            "Bhiwandi Knits · 120 yd Fleece",
            "4-Point Vision AI scored 31.5 pts/100 sq.yd (3.8% shrinkage). Draft debit note & priority replacement.",
            46200, "pending", "35m ago"
        ),
        (
            "APP-04", "Poly bag 14 x 20 in, printed", "Trims PO",
            "Rangoli Polypack · 8,040 pcs for SW-12",
            "Standard 3% wastage BOM explosion; lead time 5 days.",
            11650, "pending", "1h ago"
        ),
    ]
    cur.executemany("INSERT INTO approvals VALUES (?,?,?,?,?,?,?,?)", approvals)

    ai_agents = [
        (
            "agent-shade", "TexRFT Shade Predictor",
            "Predicts lab-to-bulk CIELAB ΔE drift and computes Kubelka-Munk corrective dosing before re-dyeing.",
            "Every dye cycle at 60% exhaustion + on spectrophotometer upload",
            json.dumps([
                "Reads live pH, temperature, conductivity & liquor ratio telemetry",
                "Predicts bulk ΔE CMC(2:1) before unloading jet machine",
                "Drafts exact dye & alkali additions for master dyer sign-off",
                "Tracks water (3,200 L/batch) and chemical rework savings"
            ]),
            "22–36 hrs/mo", "₹1.8 L–₹3.6 L/mo", "On duty", "10m ago",
            "Flagged DB-4091 (ΔE 1.72) & DB-4092 (ΔE 1.48); corrective recipes queued."
        ),
        (
            "agent-vision", "TexRFT 4-Point Vision Inspector",
            "Grades greige & finished fabric rolls via ASTM D5430 4-Point Vision AI before fabric hits cutting.",
            "On every incoming fabric roll scan at inspection table",
            json.dumps([
                "Classifies holes, slubs, oil stains, barre & shade drift",
                "Computes points per 100 sq.yd and GSM/shrinkage variance",
                "Auto-quarantines rolls > 24 pts and drafts vendor debit notes",
                "Feeds shrinkage % directly to CAD marker optimization"
            ]),
            "18–28 hrs/mo", "₹1.2 L–₹2.5 L/mo", "On duty", "35m ago",
            "Quarantined RL-26-8842 (31.5 pts) before SW-12 cutting; saved ~280 defective garments."
        ),
        (
            "agent-dhu", "TexRFT Inline DHU Coach",
            "Monitors hourly line efficiency and end-line rejection to keep DHU under 2.5% and prevent rework.",
            "Every hour across both shifts on Yarn, Knit, Stitch & Finish lines",
            json.dumps([
                "Detects efficiency drops > 10 pts below target",
                "Correlates defect Pareto spikes to machine calibration drift",
                "Recommends operator rebalancing across stitching lines",
                "Alerts supervisors immediately on seam-taping leakage spikes"
            ]),
            "16–26 hrs/mo", "₹95K–₹1.9 L/mo", "On duty", "22m ago",
            "Line 2 at 72% eff / 3.1% DHU; recommended moving 2 floaters from Line 1."
        ),
        (
            "agent-tna", "TexRFT TNA & Material Watcher",
            "Prevents rush-induced quality failures by watching 9-milestone TNA calendars and fabric days of cover.",
            "Daily at 8:30 AM and whenever a milestone or godown count updates",
            json.dumps([
                "Tracks free stock vs supplier lead time across all open styles",
                "Flags rush-rework risk when fabric shortages compress sewing days",
                "Proposes TNA re-plans with recovered slack days",
                "Routes shortage PO drafts to owner for sign-off"
            ]),
            "18–30 hrs/mo", "₹90K–₹2.4 L/mo", "On duty", "11m ago",
            "2 styles short of fabric (WC-31, SW-12); KC-08 finishing 4d late."
        ),
        (
            "agent-costing", "TexRFT Costing & Tech-Pack Auditor",
            "Audits buyer tech packs for BOM completeness, trim compatibility, and shrinkage-adjusted marker costing.",
            "Whenever a new buyer tech pack or style order lands",
            json.dumps([
                "Checks seam-tape adhesion compatibility with fabric PU coating",
                "Explodes BOM with 3% wastage and DTM shade-lot matching rules",
                "Builds costed shell (fabric + CMT + trims + packing) leaving price to owner",
                "Prevents 2nd/3rd sample rejections with pre-production RFT checklist"
            ]),
            "12–20 hrs/mo", "₹65K–₹1.8 L/mo", "On duty", "2h ago",
            "Audited 5 active BOMs; flagged SW-12 navy zip DTM shade verification."
        ),
        (
            "agent-aql", "TexRFT AQL Dispatch Gatekeeper",
            "Predicts AQL 2.5 final buyer inspection pass probability and prepares zero-error dispatch papers.",
            "48 hours before planned ex-factory date for every style order",
            json.dumps([
                "Combines dye RFT, 4-point roll grade & inline DHU into AQL pass score",
                "Blocks inspection booking if predicted pass rate < 92%",
                "Prepares packing list, LR, and GST e-way bill drafts",
                "Maintains full batch-to-carton quality traceability"
            ]),
            "10–18 hrs/mo", "₹60K–₹1.5 L/mo", "On duty", "48m ago",
            "RP-14 predicted 97.4% AQL pass (booked); RS-22 at 89.2% — finish QC rework first."
        ),
    ]
    cur.executemany("INSERT INTO ai_agents VALUES (?,?,?,?,?,?,?,?,?,?)", ai_agents)

    pulse_events = [
        ("TexRFT Shade Predictor: DB-4091 (SW-12 School Navy) drifted to ΔE 1.72 — corrective dose queued for sign-off", "AI Agent", "warning", "10m ago"),
        ("TexRFT TNA Watcher: RS-22 QC is 2 days overdue; buyer ex-factory in 6 days", "AI Agent", "critical", "14m ago"),
        ("TexRFT 4-Point Vision: Quarantined Fleece roll RL-26-8842 (31.5 pts/100 sq.yd, 3.8% shrinkage) before cutting", "AI Agent", "critical", "35m ago"),
        ("Stitching Line 2 efficiency dropped to 72% (DHU 3.1%) — supervisor Keval Shah notified", "System", "warning", "45m ago"),
        ("Sealwell Tapes dispatched 9,800 m Hot-Melt Seam Tape (PO/TYR/26-27/0448)", "Team", "info", "54m ago"),
        ("RP-14 Ripstop Poncho: 4,090 of 6,400 pcs packed; AQL 2.5 inspection booked for 16 Dec (97.4% pass prob)", "AI Agent", "success", "1h ago"),
    ]
    cur.executemany(
        "INSERT INTO factory_pulse (message, actor, severity, created_at) VALUES (?,?,?,?)",
        pulse_events,
    )


def log_pulse(conn: sqlite3.Connection, message: str, actor: str = "AI Agent", severity: str = "info") -> None:
    conn.execute(
        "INSERT INTO factory_pulse (message, actor, severity, created_at) VALUES (?,?,?,?)",
        (message, actor, severity, "Just now"),
    )


def _seed_auth(conn: sqlite3.Connection) -> None:
    import hashlib
    import bcrypt

    pw_hash = bcrypt.hashpw(b"TexRFT@2026", bcrypt.gensalt()).decode("utf-8")
    now = _now_iso()
    users = [
        ("USR-01", "jignesh@taptitextiles.in", "Jignesh Patel", "owner", pw_hash, 1, now),
        ("USR-02", "meera@taptitextiles.in", "Meera Shah", "master_dyer", pw_hash, 1, now),
        ("USR-03", "kiran@taptitextiles.in", "Kiran Joshi", "qc_lead", pw_hash, 1, now),
        ("USR-04", "keval@taptitextiles.in", "Keval Shah", "floor_supervisor", pw_hash, 1, now),
        ("USR-05", "priya@taptitextiles.in", "Priya Nair", "merchandiser", pw_hash, 1, now),
    ]
    conn.executemany("INSERT INTO users VALUES (?,?,?,?,?,?,?)", users)

    demo_key = "texrft_live_demo_rft_key_2026"
    demo_hash = hashlib.sha256(demo_key.encode("utf-8")).hexdigest()
    conn.execute(
        "INSERT INTO api_keys VALUES (?,?,?,?,?,?,?,?)",
        (
            "KEY-01",
            "Default MCP Agent Key",
            "texrft_live_demo_r…",
            demo_hash,
            json.dumps(["mcp:read", "mcp:write", "api:read", "api:write"]),
            "jignesh@taptitextiles.in",
            0,
            now,
        ),
    )
    conn.execute(
        "INSERT INTO audit_logs (actor_email, actor_name, actor_role, action, entity_type, entity_id, detail, created_at) VALUES (?,?,?,?,?,?,?,?)",
        (
            "jignesh@taptitextiles.in",
            "Jignesh Patel",
            "owner",
            "SYSTEM_INIT",
            "plant",
            "SURAT-01",
            "Initialized TexRFT AI GA Governance, RBAC roles, and default MCP key",
            now,
        ),
    )


def record_audit(
    conn: sqlite3.Connection,
    user: dict[str, Any],
    action: str,
    entity_type: str,
    entity_id: str,
    detail: str,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_logs (actor_email, actor_name, actor_role, action, entity_type, entity_id, detail, created_at)
        VALUES (?,?,?,?,?,?,?,?)
        """,
        (
            user.get("email", "system@texrft.local"),
            user.get("name", "System"),
            user.get("role", "system"),
            action,
            entity_type,
            entity_id,
            detail,
            _now_iso(),
        ),
    )


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]


def _seed_floor_sme(conn: sqlite3.Connection) -> None:
    now = _now_iso()
    genealogy = [
        ("GEN-01", "YL-26-4401 (30s Combed Cotton)", "Vardhman Yarns", "GR-8841", "DB-4091", "RL-26-8841", "CL-2409", "SW-12", "CTN-26-110", "active", "", now),
        ("GEN-02", "YL-26-4401 (30s Combed Cotton)", "Vardhman Yarns", "GR-8842", "DB-4091", "RL-26-8842", "CL-2410", "SW-12", "HOLD", "quarantined", "High 4-pt defects (31.5 pts) + 3.8% warp shrinkage", now),
        ("GEN-03", "YL-26-4418 (190T Ripstop Nylon)", "Century Enka", "GR-8810", "DB-4088", "RL-26-8810", "CL-2395", "RP-14", "CTN-26-081", "active", "", now),
        ("GEN-04", "YL-26-4422 (210T Polyester PU)", "Reliance Recron", "GR-8825", "DB-4092", "RL-26-8825", "CL-2401", "RS-22", "CTN-26-094", "active", "", now),
        ("GEN-05", "YL-26-4430 (200T Kids PVC-Free)", "Surat Polytex", "GR-8833", "DB-4089", "RL-26-8833", "CL-2404", "KC-08", "CTN-26-099", "active", "", now),
    ]
    conn.executemany("INSERT INTO lot_genealogy VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", genealogy)

    lab_dips = [
        ("LD-901", "SW-12", "School Navy 19-4024", "Satluj Uniform House", "Opt B", 0.42, 0.51, 0.48, 0.09, 0, "approved", 1, now),
        ("LD-902", "RS-22", "Hi-Vis Olive 18-0521", "Vaigai Riders Gear", "Opt A", 0.61, 1.14, 0.92, 0.53, 1, "submitted", 0, now),
        ("LD-903", "RP-14", "Monsoon Teal 18-4726", "Mazhai Retail", "Opt C", 0.31, 0.38, 0.35, 0.07, 0, "approved", 1, now),
        ("LD-904", "KC-08", "Sunshine Yellow 13-0859", "Chinnu Kids Stores", "Opt A", 0.55, 0.62, 0.59, 0.07, 0, "submitted", 0, now),
    ]
    conn.executemany("INSERT INTO lab_dips VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", lab_dips)

    process_logs = [
        ("PRC-01", "DB-4091", 68.0, 410.0, 11.2, 8.2, 4.4, 62.5, "BLOCK", "Water hardness 68 ppm (>50 ppm limit) & pH 11.2 — likely cause of ΔE 1.72 drift", now),
        ("PRC-02", "DB-4088", 24.0, 185.0, 5.2, 6.0, 5.1, 130.0, "PASS", "Soft water & liquor ratio 1:6 within spec; first-pass RFT achieved", now),
        ("PRC-03", "DB-4092", 54.0, 340.0, 5.8, 7.8, 4.7, 128.0, "WARN", "Water hardness slightly elevated (54 ppm); sequestering agent +0.5 g/L advised", now),
    ]
    conn.executemany("INSERT INTO dye_process_logs VALUES (?,?,?,?,?,?,?,?,?,?,?)", process_logs)

    release_gates = [
        ("FRG-01", "RL-26-8810", "RP-14", 0.21, 0.24, "Band A1", -1.4, -1.2, 115.0, 116.2, 1, "released", now),
        ("FRG-02", "RL-26-8841", "SW-12", 0.34, 0.38, "Band A1", -2.1, -1.8, 240.0, 242.0, 1, "released", now),
        ("FRG-03", "RL-26-8842", "SW-12", 0.64, 0.58, "Hold", -3.8, -3.4, 240.0, 251.5, 0, "blocked_csc", now),
        ("FRG-04", "RL-26-8825", "RS-22", 0.29, 0.31, "Band A2", -3.2, -2.6, 145.0, 146.5, 0, "blocked_shrinkage", now),
    ]
    conn.executemany("INSERT INTO fabric_release_gates VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", release_gates)

    tls_audits = [
        ("TLS-01", "L-STITCH-2", "Ramesh Solanki", "Hot-Melt Seam Taping", "RS-22", 7, 2, "2/7 micro-bubbles at shoulder seam junction", "RED", "STOP operation · Recalibrate roller pressure & 100% check last 30 pcs", "Keval Shah", "seed-tls-1", now),
        ("TLS-02", "L-STITCH-2", "Kavita Parmar", "Zipper Fly Attach", "SW-12", 7, 1, "1/7 uneven topstitch tension", "YELLOW", "Supervisor 5-min coaching & re-audit in 60 min", "Keval Shah", "seed-tls-2", now),
        ("TLS-03", "L-STITCH-1", "Dinesh Patel", "Hood Drawcord Hem", "RP-14", 7, 0, "Zero defects across 7 consecutive pieces", "GREEN", "Continue production · Next roving check in 2 hrs", "Kiran Joshi", "seed-tls-3", now),
        ("TLS-04", "L-FINISH-1", "Meena Rathod", "Kids Snap Button Pull Test", "KC-08", 7, 0, "All 7 snaps passed 90N pull test", "GREEN", "Continue production · Log kids safety batch", "Kiran Joshi", "seed-tls-4", now),
    ]
    conn.executemany("INSERT INTO traffic_light_audits VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", tls_audits)

    compliance = [
        ("CMP-01", "RP-14", "ISO 811 Hydrostatic Head", "Waterproofness", "5,400 mm H2O", "≥ 5,000 mm H2O", "PASS", "Tapti In-House Lab", now),
        ("CMP-02", "RS-22", "ASTM D1683 Seam-Tape Bond", "Seam Integrity", "16.2 N/25mm", "≥ 20.0 N/25mm", "FAIL", "Tapti In-House Lab", now),
        ("CMP-03", "SW-12", "ISO 105-C06 Wash Fastness", "Color Fastness", "Grade 4-5", "≥ Grade 4", "PASS", "SGS Surat", now),
        ("CMP-04", "KC-08", "EN 71 / Needle Metal-Free Policy", "Kids Safety", "0 broken needles · 1.0mm Fe pass", "Zero ferrous metal", "PASS", "Tapti QC Gate", now),
        ("CMP-05", "SW-12", "ZDHC MRSL v3.1 / OEKO-TEX 100", "Chemical Safety", "Compliant Lot Cert #OT-26-881", "MRSL Level 3", "PASS", "Hohenstein India", now),
    ]
    conn.executemany("INSERT INTO compliance_tests VALUES (?,?,?,?,?,?,?,?,?)", compliance)


def _seed_platform(conn: sqlite3.Connection) -> None:
    now = _now_iso()
    channels = [
        ("ALT-01", "Master Dyer WhatsApp Group", "whatsapp", "+91-98250-00102", "warning", 1, now),
        ("ALT-02", "Plant Owner Telegram Escalations", "telegram", "@tapti_plant_alerts", "critical", 1, now),
        ("ALT-03", "QAD Head Daily Shift Digest", "smtp", "kiran@taptitextiles.in", "warning", 1, now),
    ]
    conn.executemany("INSERT INTO alert_channels VALUES (?,?,?,?,?,?,?)", channels)
