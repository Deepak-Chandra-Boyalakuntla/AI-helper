# ResQNet AI — API & Multi-Agent Architecture Reference

## Core API Endpoints

### Authentication
- `POST /api/auth/register` — Register `citizen` or `volunteer` account, returns JWT.
- `POST /api/auth/login` — Authenticate user, returns JWT + role.
- `GET /api/auth/me` — Return current authenticated user profile.

### Incidents & Triage
- `POST /api/incidents` — Create incident (auto-detects/translates EN/TE/HI, checks duplicates, triggers 22-agent coordinator if `run_agents=true`).
- `GET /api/incidents` — List incidents with optional `hazard_type`, `urgency`, `status`, `search`.
- `GET /api/incidents/{id}` — Full incident details, classifications, risk assessments, timeline.
- `PATCH /api/incidents/{id}` — Update incident status/fields (requires `admin`, `responder`, or `coordinator`).
- `POST /api/incidents/{id}/verify` — Verify incident & location (requires `admin`, `responder`, or `coordinator`).
- `POST /api/incidents/{id}/assign` — Assign responder and/or simulated vehicle (requires `admin`, `responder`, or `coordinator`).
- `DELETE /api/incidents/{id}` — Delete incident (requires `admin`).

### AI Agents
- `GET /api/agents` — List all 22 AI agents and run counters.
- `POST /api/agents/run` — Execute Central Coordinator on an incident or general scenario.
- `GET /api/agents/activity` — Retrieve agent execution logs (`run_id`, reasoning, mode, duration).

### Alerts, Map, Shelters, Volunteers, Comms
- `GET /api/alerts`, `POST /api/alerts`
- `GET /api/map/incidents`, `GET /api/map/shelters`, `GET /api/map/resources`
- `GET /api/shelters`, `POST /api/shelters`, `PATCH /api/shelters/{id}`
- `GET /api/volunteers`, `POST /api/volunteers`, `PATCH /api/volunteers/{id}`
- `GET /api/emergency-contacts`
- `GET /api/communications`, `POST /api/communications/{id}/approve`

### Logistics & Supply Chain
- `GET /api/warehouses`
- `GET /api/inventory`, `POST /api/inventory`, `PATCH /api/inventory/{id}`
- `GET /api/relief-orders`, `POST /api/relief-orders`, `PATCH /api/relief-orders/{id}`
- `GET /api/vehicles`, `POST /api/vehicles`, `PATCH /api/vehicles/{id}`
- `GET /api/routes`

### Voice, WhatsApp, Assistant, Simulations & Analytics
- `POST /api/voice/transcribe`, `GET /api/voice/history`
- `GET /api/whatsapp/webhook`, `POST /api/whatsapp/webhook`, `POST /api/whatsapp/simulator`, `GET /api/whatsapp/messages`
- `POST /api/assistant/chat`
- `POST /api/simulations/run`
- `GET /api/analytics`, `GET /api/audit-logs`, `GET /api/weather`, `GET /api/health`
- `WS /ws/events` — Real-time WebSocket event stream.
