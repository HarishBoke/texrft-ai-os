from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler

from backend.db import get_conn
from backend.rft_engine import run_named_agent

_scheduler: BackgroundScheduler | None = None

SCHEDULE_DEFINITIONS = [
    {
        "id": "job-tna-morning",
        "name": "Morning 8:30 AM TNA & Material Cover Scan",
        "agent_id": "agent-tna",
        "cron_label": "Daily at 08:30 IST",
        "interval_minutes": 1440,
    },
    {
        "id": "job-floor-hourly",
        "name": "Hourly Shop-Floor Efficiency & DHU Watch",
        "agent_id": "agent-dhu",
        "cron_label": "Every 60 minutes (Shifts A & B)",
        "interval_minutes": 60,
    },
    {
        "id": "job-dye-telemetry",
        "name": "Dye-House ΔE Drift & Bath Telemetry Check",
        "agent_id": "agent-shade",
        "cron_label": "Every 30 minutes",
        "interval_minutes": 30,
    },
]

_last_runs: dict[str, dict[str, Any]] = {}


def execute_scheduled_job(job_id: str) -> dict[str, Any]:
    defn = next((d for d in SCHEDULE_DEFINITIONS if d["id"] == job_id), None)
    if not defn:
        raise ValueError(f"Unknown schedule job: {job_id}")
    conn = get_conn()
    try:
        res = run_named_agent(defn["agent_id"], conn)
        _last_runs[job_id] = {
            "ran_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "summary": res["summary"],
        }
        return {"job_id": job_id, "name": defn["name"], **res}
    finally:
        conn.close()


def start_scheduler() -> None:
    global _scheduler
    if _scheduler and _scheduler.running:
        return
    _scheduler = BackgroundScheduler(timezone="UTC")
    for defn in SCHEDULE_DEFINITIONS:
        _scheduler.add_job(
            execute_scheduled_job,
            "interval",
            minutes=defn["interval_minutes"],
            id=defn["id"],
            args=[defn["id"]],
            replace_existing=True,
        )
    _scheduler.start()


def stop_scheduler() -> None:
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        _scheduler = None


def list_schedules() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for defn in SCHEDULE_DEFINITIONS:
        job = _scheduler.get_job(defn["id"]) if _scheduler else None
        next_run = (
            job.next_run_time.strftime("%Y-%m-%d %H:%M UTC")
            if job and job.next_run_time
            else "Scheduled on server start"
        )
        last = _last_runs.get(defn["id"])
        items.append(
            {
                **defn,
                "active": bool(job),
                "next_run_utc": next_run,
                "last_run_utc": last["ran_at"] if last else "Pending first trigger",
                "last_summary": last["summary"] if last else "Ready",
            }
        )
    return items
