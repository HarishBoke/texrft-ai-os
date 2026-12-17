-- TexRFT AI Data Engineering — Bronze -> Silver -> Gold Shift RFT Feature Table
-- Compatible with PostgreSQL 16 + TimescaleDB continuous aggregates and dbt-postgres / DuckDB.

WITH bronze_telemetry AS (
    SELECT
        time_bucket('15 minutes', logged_at) AS bucket_15m,
        batch_id,
        machine_id,
        AVG(water_hardness_ppm) AS avg_hardness_ppm,
        AVG(bath_ph) AS avg_bath_ph,
        MAX(temp_peak_c) AS peak_temp_c,
        SUM(CASE WHEN gate_status = 'BLOCK' THEN 1 ELSE 0 END) AS blocked_gate_events
    FROM dye_process_telemetry
    GROUP BY 1, 2, 3
),
silver_genealogy AS (
    SELECT
        g.yarn_lot_id,
        g.yarn_supplier,
        g.dye_batch_id,
        g.style_code,
        g.status AS lot_status,
        t.bucket_15m,
        t.avg_hardness_ppm,
        t.avg_bath_ph,
        t.peak_temp_c,
        t.blocked_gate_events
    FROM lot_genealogy g
    LEFT JOIN bronze_telemetry t
      ON g.dye_batch_id = t.batch_id
),
gold_ml_features AS (
    SELECT
        s.yarn_supplier,
        s.yarn_lot_id,
        s.style_code,
        COUNT(DISTINCT s.dye_batch_id) AS batches_run,
        ROUND(AVG(s.avg_hardness_ppm)::numeric, 2) AS mean_water_hardness_ppm,
        ROUND(AVG(s.avg_bath_ph)::numeric, 2) AS mean_bath_ph,
        SUM(COALESCE(s.blocked_gate_events, 0)) AS total_process_blocks,
        SUM(CASE WHEN s.lot_status = 'quarantined' THEN 1 ELSE 0 END) AS quarantined_lots
    FROM silver_genealogy s
    GROUP BY 1, 2, 3
)
SELECT * FROM gold_ml_features
ORDER BY quarantined_lots DESC, total_process_blocks DESC;
