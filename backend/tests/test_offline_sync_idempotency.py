import os
import sqlite3
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

SYNC_TEST_DB = BACKEND_DIR / "test_offline_sync.db"
if SYNC_TEST_DB.exists():
    SYNC_TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{SYNC_TEST_DB.as_posix()}"

from fastapi.testclient import TestClient  # noqa: E402
from app.database.init_db import init_db  # noqa: E402
from app.database.session import engine  # noqa: E402
from app.main import app  # noqa: E402


def test_offline_sync_idempotency_and_schema_upgrade():
    init_db()
    with TestClient(app) as client:
        payload = {
            "description": "Offline report: river bund overflowing near Krishnalanka, 12 families need rescue boat.",
            "original_language": "en",
            "hazard_type": "flood",
            "urgency": "high",
            "source_channel": "web_offline_pwa",
            "is_simulated": True,
            "client_report_id": "OFF-11111111-2222-3333-4444-555555555555",
            "recorded_offline_at": "2026-12-10T11:25:00Z",
            "location": {
                "name": "Krishnalanka Offline Pin",
                "latitude": 16.5015,
                "longitude": 80.6392,
                "is_simulated": True,
                "confirmed_by_user": True,
            },
            "run_agents": True,
        }

        # 1. First sync creates the incident
        r1 = client.post("/api/incidents/sync", json=payload)
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["already_synced"] is False
        inc_id = d1["incident"]["id"]
        code = d1["incident"]["report_code"]
        assert d1["incident"]["client_report_id"] == payload["client_report_id"]
        assert d1["incident"]["recorded_offline_at"] == payload["recorded_offline_at"]
        assert any(t["event_type"] == "offline_synced" for t in d1["incident"]["timeline"])

        # 2. Retry with same client_report_id prevents duplicate creation
        r2 = client.post("/api/incidents/sync", json=payload)
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        assert d2["already_synced"] is True
        assert d2["incident"]["id"] == inc_id
        assert d2["incident"]["report_code"] == code

        # 3. Also check POST /api/incidents with same client_report_id is idempotent
        r3 = client.post("/api/incidents", json=payload)
        assert r3.status_code == 201
        assert r3.json()["already_synced"] is True
        assert r3.json()["incident"]["id"] == inc_id

        # 4. Verify only ONE record with that client_report_id exists in DB
        all_items = client.get("/api/incidents").json()["items"]
        matched = [i for i in all_items if i.get("client_report_id") == payload["client_report_id"]]
        assert len(matched) == 1

    # Verify SQLite column exists directly via sqlite3
    conn = sqlite3.connect(SYNC_TEST_DB)
    cols = {row[1] for row in conn.execute("PRAGMA table_info(incidents)").fetchall()}
    conn.close()
    assert "client_report_id" in cols
    assert "recorded_offline_at" in cols

    engine.dispose()
    if SYNC_TEST_DB.exists():
        SYNC_TEST_DB.unlink()
