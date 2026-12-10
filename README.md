# ResQNet AI

**Predict Before. Prepare Early. Respond Faster. Recover Smarter.**

Multi-Hazard Intelligent Disaster Prediction, Prevention, Emergency Response & Recovery Platform built with **FastAPI + SQLAlchemy + SQLite (PostgreSQL-ready)** and **React + TypeScript + Vite + Tailwind CSS + Leaflet + Recharts**.

---

## Architecture Overview

- **Frontend (`frontend/`)**: 24-page responsive emergency command-centre PWA in React + TypeScript + Tailwind CSS with global EN/Telugu/Hindi switcher, Dark/Light themes (`localStorage` preferences), Service Worker (`public/sw.js`), IndexedDB offline emergency report queue (`PENDING SYNC` -> auto-sync), Leaflet + OpenStreetMap interactive disaster map, Recharts analytics, WebSocket live updates, Voice reporting (`MediaRecorder` + Web Speech API), and WhatsApp Simulator.
- **Backend (`backend/`)**: FastAPI REST + WebSocket server with PBKDF2-HMAC-SHA256 authentication, JWT tokens, RBAC (`admin`, `responder`, `coordinator`, `volunteer`, `citizen`), 22 SQLAlchemy models persisted in `resqnet.db`, and 22 executable AI agents.
- **Multi-Agent AI (`backend/app/agents/`)**: Central `AI Emergency Command Coordinator` orchestrating 21 specialist agents (Weather, Hazard Detection, Risk Assessment, Early Warning, Location Verification, Emergency Communication, Fire & Rescue, Medical, Police, Disaster Response, Inventory & Logistics, Vehicle Tracking, Route Planning, Shelter Management, Volunteer Coordination, Public Information, Situation Report, Incident Timeline, Personal Safety Assistant, Misinformation Detection, Recovery Analytics). Uses optional LLM API (`LLM_API_KEY`) with deterministic rule-based fallback.

---

## Demo Accounts

Seeded automatically on first backend startup:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@resqnet.ai` | `Admin@1234` |
| **Responder** | `responder@resqnet.ai` | `Rescue@1234` |
| **Citizen** | `citizen@resqnet.ai` | `Citizen@1234` |

---

## Installation & Run Commands

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Interactive Swagger API Docs: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/api/health`

### 2. Frontend (React + Vite)

In a second terminal:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

- Open `http://localhost:5173` (Vite proxies `/api` and `/ws` to `http://127.0.0.1:8000`).

---

## Running Tests

### Backend Automated E2E & Persistence Tests

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_resqnet_e2e.py -v
```

### Frontend TypeScript & Production Build Verification

```powershell
cd frontend
npm.cmd run build
```

---

## Vercel Deployment

The repository is a monorepo. Keep the Vercel **Root Directory** empty, or set it to
`frontend/` and redeploy.

- If deploying from the repository root, the root `vercel.json` builds `frontend/`
  and publishes `frontend/dist`.
- If setting **Root Directory** to `frontend`, `frontend/vercel.json` supplies the
  React Router fallback. Select **Vite** as the framework preset, and use:
  - Build Command: `npm run build`
  - Output Directory: `dist`

The rewrites in these files send client-side routes such as `/map`, `/login`, and
`/analytics` to `index.html`. The FastAPI backend must be deployed separately and
its public URL configured as `VITE_API_BASE_URL` if frontend and backend are on
different domains. Set this variable in Vercel's Environment Variables settings,
for example `https://your-backend.example.com`. The frontend will use it for
REST and WebSocket connections.

---

## Integration Configuration Guide

Copy `.env.example` to `backend/.env` (or root `.env`) to enable external providers:

- `DATABASE_URL`: Defaults to `sqlite:///./resqnet.db`. Set to `postgresql+psycopg://user:pass@host:5432/resqnet` for PostgreSQL.
- `LLM_API_KEY` & `LLM_PROVIDER`: Optional OpenAI-compatible API key. Leave blank to run the deterministic rule-based multi-agent engine.
- `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`: Optional Meta WhatsApp Business Cloud API credentials. Leave blank to run in Simulator Mode.
- `OPENAI_API_KEY`: Optional server-side Whisper transcription for `/api/voice/transcribe`. Without it, browser Web Speech API + manual text fallback are used; failed/empty transcriptions never invent transcripts.
- `ENABLE_EXTERNAL_FEEDS=true`: Enables live Open-Meteo weather and USGS earthquake feeds.

---

## Real vs. Simulated Functionality

| Capability | Status in Default Hackathon Mode |
| :--- | :--- |
| FastAPI REST & WebSocket Server | **Real** (live server & endpoints) |
| SQLite Database Persistence (22 tables) | **Real** (persists across restarts) |
| Auth, PBKDF2 Hashing, JWT & RBAC | **Real** |
| 22-Agent Orchestration & Logs | **Real** execution (`rule_based` fallback; optional `LLM` when key set) |
| Multilingual Translation (EN/TE/HI) | **Real** local domain engine + script detection |
| Voice Audio Capture & Transcript Handling | **Real** browser capture; never fakes STT output on failure |
| WhatsApp Webhook & State Machine | **Real** DB-backed workflow; Cloud API transport is **Simulated** unless credentials set |
| Emergency Dispatch & Vehicles & Road Closures | **Simulated** (`DEMO MODE` — never calls 112/101/108 automatically) |
| Weather & Seismic Feeds | **Simulated** (`DEMO MODE`) unless `ENABLE_EXTERNAL_FEEDS=true` |
