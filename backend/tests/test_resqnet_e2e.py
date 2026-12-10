import os
import sys
from pathlib import Path

# Ensure backend/ is on sys.path and use a dedicated test SQLite file
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = BACKEND_DIR / "test_resqnet.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.database.init_db import init_db  # noqa: E402

init_db()


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_health_and_seeded_agents():
    with TestClient(app) as client:
        r = client.get("/api/health")
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "ok"
        assert data["database"] == "connected"
        assert data["agents_loaded"] == 22


def test_auth_rbac_and_crud_persistence():
    with TestClient(app) as client:
        # Register a citizen
        reg = client.post("/api/auth/register", json={
            "email": "tester@resqnet.ai",
            "full_name": "Tester Citizen",
            "password": "Password123",
            "preferred_language": "te",
        })
        assert reg.status_code == 201
        citizen_token = reg.json()["access_token"]

        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {citizen_token}"})
        assert me.status_code == 200
        assert me.json()["role"] == "citizen"

        # Citizen cannot approve communication dispatch (RBAC)
        comms = client.get("/api/communications").json()["items"]
        if comms:
            forbidden = client.post(
                f"/api/communications/{comms[0]['id']}/approve",
                headers={"Authorization": f"Bearer {citizen_token}"},
            )
            assert forbidden.status_code == 403

        admin_token = _login(client, "admin@resqnet.ai", "Admin@1234")

        # Create incident and verify persistence
        inc_resp = client.post("/api/incidents", json={
            "description": "Severe flood water rising rapidly near Prakasam Barrage, 30 families need boat rescue.",
            "original_language": "en",
            "source_channel": "web",
            "is_simulated": True,
            "location": {
                "name": "Prakasam Barrage Bund",
                "latitude": 16.5055,
                "longitude": 80.6050,
                "is_simulated": True,
                "confirmed_by_user": True,
            },
            "run_agents": True,
        }, headers={"Authorization": f"Bearer {citizen_token}"})
        assert inc_resp.status_code == 201, inc_resp.text
        inc_id = inc_resp.json()["incident"]["id"]
        assert inc_resp.json()["orchestration"]["summary"]["hazard"] == "flood"

        # Retrieve from list & detail
        fetched = client.get(f"/api/incidents/{inc_id}")
        assert fetched.status_code == 200
        assert fetched.json()["hazard_type"] == "flood"
        assert len(fetched.json()["timeline"]) >= 2

        # Admin verifies & updates incident
        ver = client.post(f"/api/incidents/{inc_id}/verify", headers={"Authorization": f"Bearer {admin_token}"})
        assert ver.status_code == 200
        assert ver.json()["verification_state"] == "verified"

        # Delete incident (cleanup) & confirm deletion
        del_r = client.delete(f"/api/incidents/{inc_id}", headers={"Authorization": f"Bearer {admin_token}"})
        assert del_r.status_code == 200
        assert client.get(f"/api/incidents/{inc_id}").status_code == 404


def test_whatsapp_telugu_flood_end_to_end_workflow():
    with TestClient(app) as client:
        admin_token = _login(client, "admin@resqnet.ai", "Admin@1234")
        phone = "+91-98888-77777"

        # 1. User sends HI
        r1 = client.post("/api/whatsapp/simulator", json={"phone": phone, "text": "HI"})
        assert r1.status_code == 200
        assert "Welcome to ResQNet AI" in r1.json()["reply"]

        # 2. User selects Telugu
        r2 = client.post("/api/whatsapp/simulator", json={"phone": phone, "text": "Telugu"})
        assert r2.status_code == 200
        assert r2.json()["language"] == "te"

        # 3. User chooses 1 (Report Emergency)
        r3 = client.post("/api/whatsapp/simulator", json={"phone": phone, "text": "1"})
        assert r3.status_code == 200

        # 4. User reports flood in Telugu
        r4 = client.post("/api/whatsapp/simulator", json={
            "phone": phone,
            "text": "మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి.",
        })
        assert r4.status_code == 200
        inc_id = r4.json()["linked_incident_id"]
        assert inc_id is not None

        # 5. User shares simulated location
        r5 = client.post("/api/whatsapp/simulator", json={
            "phone": phone,
            "message_type": "location",
            "latitude": 16.5015,
            "longitude": 80.6392,
        })
        assert r5.status_code == 200
        assert r5.json()["menu_state"] == "awaiting_location_confirmation"

        # 6. User confirms affected location -> triggers AI coordinator
        r6 = client.post("/api/whatsapp/simulator", json={"phone": phone, "text": "YES", "confirm_location": True})
        assert r6.status_code == 200
        assert r6.json()["menu_state"] == "main_menu"

        # 7. Check incident appears on map & admin comms queue
        map_incs = client.get("/api/map/incidents").json()["items"]
        assert any(i["id"] == inc_id for i in map_incs)

        comms = [c for c in client.get("/api/communications").json()["items"] if c["incident_id"] == inc_id]
        assert len(comms) >= 1
        assert comms[0]["status"] == "Awaiting Authorisation"

        # 8. Admin approves simulated dispatch
        app_res = client.post(
            f"/api/communications/{comms[0]['id']}/approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert app_res.status_code == 200
        assert app_res.json()["status"] == "Sent"

        # 9. Inventory & Relief order approval + simulated vehicle assignment
        orders = [o for o in client.get("/api/relief-orders").json()["items"] if o["incident_id"] == inc_id]
        assert len(orders) >= 1
        vehicles = client.get("/api/vehicles").json()["items"]
        avail_veh = next(v for v in vehicles if v["status"] == "Available")

        ro_upd = client.patch(
            f"/api/relief-orders/{orders[0]['id']}",
            json={"status": "Approved", "vehicle_id": avail_veh["id"]},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert ro_upd.status_code == 200
        assert ro_upd.json()["status"] == "Approved"

        # 10. WhatsApp history has outbound status updates
        msgs = client.get("/api/whatsapp/messages", params={"phone": phone}).json()["items"]
        outbound = [m for m in msgs if m["direction"] == "outbound"]
        assert any("ResQNet" in m["raw_text"] for m in outbound)


def test_voice_success_and_honest_failure_and_simulation():
    with TestClient(app) as client:
        # Honest failure when no STT provider and no transcript
        fail_r = client.post("/api/voice/transcribe", data={"language": "te"}, files={"audio": ("clip.webm", b"1234", "audio/webm")})
        assert fail_r.status_code == 200
        assert fail_r.json()["status"] == "unavailable"
        assert fail_r.json()["original_transcript"] == ""

        # Success when browser transcript is provided
        ok_r = client.post("/api/voice/transcribe", data={
            "language": "hi",
            "transcript_text": "विजयवाड़ा में बाढ़ का पानी बढ़ रहा है, नाव की मदद चाहिए।",
        })
        assert ok_r.status_code == 200
        assert ok_r.json()["status"] == "transcribed"
        assert ok_r.json()["extracted_hazard"] == "flood"

        # Disaster simulation lab
        sim = client.post("/api/simulations/run", json={
            "hazard_type": "cyclone",
            "area_name": "Kakinada Coastal Ward",
            "latitude": 16.9891,
            "longitude": 82.2475,
            "affected_population": 400,
            "blocked_roads": ["Harbor Causeway"],
        })
        assert sim.status_code == 200
        assert sim.json()["simulated"] is True
        assert sim.json()["orchestration"]["summary"]["hazard"] == "cyclone"
