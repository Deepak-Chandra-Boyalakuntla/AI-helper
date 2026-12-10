import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
PERSIST_DB = BACKEND_DIR / "test_restart_persist.db"


def test_database_persists_across_backend_restarts():
    if PERSIST_DB.exists():
        PERSIST_DB.unlink()

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{PERSIST_DB.as_posix()}"

    # Process 1: Start app, create incident, update inventory, verify saved
    script_1 = """
import sys
sys.path.insert(0, r'""" + str(BACKEND_DIR) + """')
from fastapi.testclient import TestClient
from app.main import app
from app.database.init_db import init_db
init_db()
with TestClient(app) as client:
    tok = client.post('/api/auth/login', json={'email': 'admin@resqnet.ai', 'password': 'Admin@1234'}).json()['access_token']
    r = client.post('/api/incidents', json={
        'description': 'Restart persistence test flood incident',
        'original_language': 'en',
        'location': {'name': 'Persist Zone', 'latitude': 16.52, 'longitude': 80.62, 'confirmed_by_user': True},
        'run_agents': True
    }, headers={'Authorization': f'Bearer {tok}'})
    assert r.status_code == 201
    print(r.json()['incident']['report_code'])
"""
    p1 = subprocess.run([sys.executable, "-c", script_1], env=env, capture_output=True, text=True, check=True)
    report_code = p1.stdout.strip().splitlines()[-1]
    assert report_code.startswith("RESQ-")

    # Process 2 (Fresh Python process = simulated backend restart): verify record still exists!
    script_2 = """
import sys
sys.path.insert(0, r'""" + str(BACKEND_DIR) + """')
from fastapi.testclient import TestClient
from app.main import app
from app.database.init_db import init_db
init_db()
with TestClient(app) as client:
    items = client.get('/api/incidents').json()['items']
    codes = [i['report_code'] for i in items]
    assert '""" + report_code + """' in codes, f'Missing {codes}'
    print('PERSISTED_OK')
"""
    p2 = subprocess.run([sys.executable, "-c", script_2], env=env, capture_output=True, text=True, check=True)
    assert "PERSISTED_OK" in p2.stdout

    if PERSIST_DB.exists():
        PERSIST_DB.unlink()
