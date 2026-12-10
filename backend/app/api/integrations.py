import json
import uuid
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy.orm import Session

from app.agents.coordinator import coordinator
from app.core.config import get_settings
from app.core.deps import get_current_user_optional, require_roles
from app.core.ws import ws_manager
from app.database.session import get_db
from app.integrations.external_feeds import fetch_earthquake_feed, fetch_weather_snapshot
from app.integrations.voice_service import process_voice_report
from app.integrations.whatsapp_service import handle_whatsapp_message
from app.models.agent import AIAgent, AgentExecutionLog
from app.models.alert import Alert, CommunicationApproval
from app.models.auth import AuditLog, User
from app.models.community import Shelter, VoiceTranscript, Volunteer, WhatsAppMessage
from app.models.incident import Incident, IncidentTimeline, Location
from app.models.logistics import InventoryItem, ReliefOrder, Vehicle
from app.schemas.common import AssistantChatRequest, SimulationRequest, WhatsAppSimulatorInput
from app.services.llm_client import call_llm_json

router = APIRouter(tags=["Voice, WhatsApp, Assistant, Simulations & Analytics"])


@router.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    settings = get_settings()
    # Quick DB probe
    agents_count = db.query(AIAgent).count()
    incidents_count = db.query(Incident).count()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "demo_mode": settings.DEMO_MODE,
        "database": "connected",
        "agents_loaded": agents_count,
        "incidents_count": incidents_count,
        "integrations": {
            "llm_configured": settings.has_llm_key,
            "whatsapp_cloud_configured": settings.has_whatsapp_credentials,
            "openai_stt_configured": bool(settings.OPENAI_API_KEY.strip()),
            "external_feeds_enabled": settings.ENABLE_EXTERNAL_FEEDS,
        },
    }


@router.get("/api/weather")
def get_weather_and_seismic(lat: float = 16.5062, lng: float = 80.6480):
    return {
        "weather": fetch_weather_snapshot(lat, lng),
        "seismic": fetch_earthquake_feed(),
    }


@router.post("/api/voice/transcribe")
async def transcribe_voice(
    language: str = Form(default="auto"),
    transcript_text: Optional[str] = Form(default=None),
    audio: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    audio_bytes = await audio.read() if audio else None
    filename = audio.filename if audio else None
    return process_voice_report(
        db=db,
        user_id=current_user.id if current_user else None,
        language=language,
        transcript_text=transcript_text,
        audio_bytes=audio_bytes,
        filename=filename,
    )


@router.get("/api/voice/history")
def list_voice_history(db: Session = Depends(get_db)):
    rows = db.query(VoiceTranscript).order_by(VoiceTranscript.created_at.desc()).limit(30).all()
    return {
        "items": [
            {
                "id": r.id,
                "language": r.language,
                "detected_language": r.detected_language,
                "original_transcript": r.original_transcript,
                "translated_transcript": r.translated_transcript,
                "extracted_hazard": r.extracted_hazard,
                "extracted_location": r.extracted_location,
                "provider": r.provider,
                "status": r.status,
                "error_message": r.error_message,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


@router.get("/api/whatsapp/webhook")
def verify_whatsapp_webhook(
    hub_mode: Optional[str] = Query(default=None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(default=None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(default=None, alias="hub.challenge"),
):
    settings = get_settings()
    if hub_mode == "subscribe" and hub_verify_token == settings.WHATSAPP_VERIFY_TOKEN:
        return Response(content=hub_challenge or "", media_type="text/plain")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


@router.post("/api/whatsapp/webhook")
async def receive_whatsapp_webhook(request: Request, db: Session = Depends(get_db)):
    """Accepts standard Meta WhatsApp Business Cloud API webhook payloads as well as simplified JSON."""
    body = await request.json()
    # Standard Meta Cloud API structure
    entries = body.get("entry", [])
    if entries:
        results = []
        for entry in entries:
            for change in entry.get("changes", []):
                val = change.get("value", {})
                for msg in val.get("messages", []):
                    phone = msg.get("from", "+91-90000-12345")
                    m_type = msg.get("type", "text")
                    text = ""
                    lat = None
                    lng = None
                    if m_type == "text":
                        text = msg.get("text", {}).get("body", "")
                    elif m_type == "location":
                        loc = msg.get("location", {})
                        lat = loc.get("latitude")
                        lng = loc.get("longitude")
                        text = loc.get("name", "Shared WhatsApp location")
                    res = handle_whatsapp_message(db, phone=phone, message_type=m_type, text=text, latitude=lat, longitude=lng)
                    results.append(res)
        return {"processed": len(results), "results": results}

    # Direct simplified webhook payload
    phone = body.get("phone", "+91-90000-12345")
    res = handle_whatsapp_message(
        db,
        phone=phone,
        message_type=body.get("message_type", "text"),
        text=body.get("text", ""),
        language=body.get("language"),
        latitude=body.get("latitude"),
        longitude=body.get("longitude"),
        confirm_location=body.get("confirm_location"),
    )
    await ws_manager.broadcast("whatsapp_message", {"phone": phone, "menu_state": res["menu_state"]})
    return res


@router.post("/api/whatsapp/simulator")
async def whatsapp_simulator_send(payload: WhatsAppSimulatorInput, db: Session = Depends(get_db)):
    res = handle_whatsapp_message(
        db=db,
        phone=payload.phone,
        message_type=payload.message_type,
        text=payload.text,
        language=payload.language,
        latitude=payload.latitude,
        longitude=payload.longitude,
        confirm_location=payload.confirm_location,
    )
    await ws_manager.broadcast("whatsapp_message", {"phone": payload.phone, "report_code": res.get("created_report_code")})
    return res


@router.get("/api/whatsapp/messages")
def list_whatsapp_messages(phone: Optional[str] = Query(default=None), db: Session = Depends(get_db)):
    settings = get_settings()
    q = db.query(WhatsAppMessage).order_by(WhatsAppMessage.id.asc())
    if phone:
        normalized_phone = phone.strip()
        if normalized_phone and not normalized_phone.startswith("+") and phone.startswith(" "):
            normalized_phone = f"+{normalized_phone}"
        q = q.filter(WhatsAppMessage.session_phone == normalized_phone)
    rows = q.limit(150).all()
    return {
        "cloud_api_connected": settings.has_whatsapp_credentials,
        "mode": "cloud_api" if settings.has_whatsapp_credentials else "simulator",
        "items": [
            {
                "id": m.id,
                "session_phone": m.session_phone,
                "direction": m.direction,
                "message_type": m.message_type,
                "language": m.language,
                "raw_text": m.raw_text,
                "translated_text": m.translated_text,
                "shared_lat": m.shared_lat,
                "shared_lng": m.shared_lng,
                "menu_state": m.menu_state,
                "linked_incident_id": m.linked_incident_id,
                "is_simulated": m.is_simulated,
                "created_at": m.created_at,
            }
            for m in rows
        ],
    }


@router.post("/api/assistant/chat")
def safety_assistant_chat(payload: AssistantChatRequest, db: Session = Depends(get_db)):
    lang = payload.language if payload.language in ("en", "te", "hi") else "en"
    msg = payload.message.lower()
    shelters = db.query(Shelter).filter(Shelter.status == "Open").limit(3).all()
    active_alerts = db.query(Alert).filter(Alert.is_active == True).limit(3).all()  # noqa: E712

    # Try optional LLM first
    llm_reply = call_llm_json(
        f"You are ResQNet Personal Safety Assistant. Respond in language code '{lang}'. Return JSON with 'reply' (string) and 'checklist' (list of 3 short action strings). Never claim earthquakes can be predicted.",
        f"User question: {payload.message}\nOpen shelters: {[s.name for s in shelters]}",
    )

    if llm_reply and llm_reply.get("reply"):
        return {
            "source_label": "AI-Generated Guidance (Verify with official authorities)",
            "official_helplines": ["112 (National Emergency)", "108 (Ambulance)", "101 (Fire)", "1078 (NDMA)"],
            "language": lang,
            "reply": llm_reply["reply"],
            "checklist": llm_reply.get("checklist", []),
            "open_shelters": [{"id": s.id, "name": s.name, "available_beds": max(0, s.capacity - s.occupancy)} for s in shelters],
            "active_alerts": [{"alert_code": a.alert_code, "title": a.title, "source_type": a.source_type} for a in active_alerts],
        }

    # Deterministic multilingual safety knowledge base
    hazard = payload.hazard_focus or "general"
    for h in ("flood", "cyclone", "fire", "earthquake", "landslide", "tsunami"):
        if h in msg or (h == "flood" and ("వరద" in msg or "बाढ़" in msg)) or (h == "fire" and ("మంట" in msg or "आग" in msg)):
            hazard = h
            break

    responses = {
        "flood": {
            "en": "FLOOD SAFETY: Move immediately to higher ground or upper floors. Turn off main electrical switches if water enters. Never walk or drive through moving floodwater (15cm can knock you down). Boil or chlorinate drinking water.",
            "te": "వరద భద్రతా సూచనలు: వెంటనే ఎత్తైన ప్రదేశానికి లేదా పై అంతస్తుకు వెళ్లండి. ఇంట్లోకి నీరు వస్తే విద్యుత్ మెయిన్ ఆఫ్ చేయండి. ప్రవహించే వరద నీటిలో నడవకండి. తాగునీటిని మరిగించి తాగండి.",
            "hi": "बाढ़ सुरक्षा निर्देश: तुरंत ऊंचे स्थान या ऊपरी मंजिल पर जाएं। घर में पानी घुसने पर बिजली का मुख्य स्विच बंद करें। बहते पानी में न चलें और न गाड़ी चलाएं। उबला हुआ पानी पिएं।",
        },
        "cyclone": {
            "en": "CYCLONE SAFETY: Stay indoors away from glass windows. Keep battery torch, power bank, medicines, and dry food ready. Listen only to official IMD/NDMA bulletins.",
            "te": "తుఫాను భద్రత: అద్దాల కిటికీలకు దూరంగా ఇంట్లోనే ఉండండి. టార్చ్, పవర్ బ్యాంక్, మందులు మరియు పొడి ఆహారం సిద్ధంగా ఉంచుకోండి.",
            "hi": "चक्रवात सुरक्षा: कांच की खिड़कियों से दूर घर के अंदर रहें। टॉर्च, पावर बैंक, दवाइयां और सूखा भोजन तैयार रखें।",
        },
        "fire": {
            "en": "FIRE SAFETY: Evacuate immediately using stairs, never elevators. Stay low under smoke, cover nose with wet cloth, and call Fire 101 or 112 once outside.",
            "te": "అగ్నిప్రమాద భద్రత: లిఫ్ట్‌కు బదులుగా మెట్ల ద్వారా వెంటనే బయటకు వెళ్లండి. పొగ కింద వంగి నడవండి. 101 లేదా 112 కు కాల్ చేయండి.",
            "hi": "आग से सुरक्षा: लिफ्ट का नहीं, सीढ़ियों का उपयोग कर तुरंत बाहर निकलें। धुएं के नीचे झुककर चलें और 101 या 112 पर कॉल करें।",
        },
        "earthquake": {
            "en": "EARTHQUAKE SAFETY: Note that earthquakes CANNOT be predicted accurately by AI or science beforehand. During shaking: DROP, COVER under sturdy furniture, and HOLD ON. Stay clear of buildings afterward.",
            "te": "భూకంప భద్రత: భూకంపాలను AI లేదా శాస్త్రం ముందుగా ఖచ్చితంగా అంచనా వేయలేవు. కంపనాల సమయంలో: కిందకు వంగి బలమైన బల్ల కింద తల దాచుకోండి (Drop, Cover, Hold On).",
            "hi": "भूकंप सुरक्षा: ध्यान दें कि भूकंप की सटीक भविष्यवाणी AI द्वारा नहीं की जा सकती। झटकों के दौरान झुकें, मजबूत मेज के नीचे छिपें और पकड़े रहें (Drop, Cover, Hold On)।",
        },
        "general": {
            "en": "GENERAL PREPAREDNESS: Keep a 72-hour go-bag (drinking water, dry rations, first-aid, torch, ID copies, essential medicines). Use the Report or SOS page to alert ResQNet or call 112.",
            "te": "సాధారణ సిద్ధత: 72 గంటలకు సరిపడా తాగునీరు, ఆహారం, ప్రథమ చికిత్స కిట్, టార్చ్ మరియు ముఖ్యమైన మందులను సిద్ధంగా ఉంచుకోండి. అత్యవసరమైతే 112 కు కాల్ చేయండి.",
            "hi": "सामान्य तैयारी: 72 घंटे की आपातकालीन किट (पीने का पानी, सूखा राशन, प्राथमिक चिकित्सा, टॉर्च, आवश्यक दवाइयां) तैयार रखें। आपातकाल में 112 डायल करें।",
        },
    }
    reply_text = responses.get(hazard, responses["general"]).get(lang, responses["general"]["en"])
    checklist = [
        "Emergency kit: 3L water/person/day, torch, first-aid, power bank",
        "Official helplines: 112 (All-in-One), 108 (Ambulance), 101 (Fire)",
        f"Nearest simulated open shelter: {shelters[0].name if shelters else 'Check Shelters page'}",
    ]

    return {
        "source_label": "AI-Assisted Guidance + Verified Official Helpline Reference",
        "official_helplines": ["112 (National Emergency)", "108 (Ambulance)", "101 (Fire)", "1078 (NDMA)"],
        "language": lang,
        "hazard_topic": hazard,
        "reply": reply_text,
        "checklist": checklist,
        "open_shelters": [{"id": s.id, "name": s.name, "available_beds": max(0, s.capacity - s.occupancy)} for s in shelters],
        "active_alerts": [{"alert_code": a.alert_code, "title": a.title, "source_type": a.source_type} for a in active_alerts],
    }


@router.post("/api/simulations/run")
async def run_disaster_simulation(
    payload: SimulationRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Creates a simulated incident, triggers all AI agents, updates map/routes/orders/vehicle, and returns full report."""
    loc = Location(
        name=f"{payload.area_name} (SIMULATED)",
        district="Simulation Zone",
        latitude=payload.latitude,
        longitude=payload.longitude,
        is_simulated=True,
        confirmed_by_user=True,
    )
    db.add(loc)
    db.flush()

    code = f"SIM-{uuid.uuid4().hex[:4].upper()}"
    desc = (
        f"[SIMULATION LAB SCENARIO] Simulated {payload.hazard_type} event in {payload.area_name}. "
        f"Estimated {payload.affected_population} affected residents. "
        f"Blocked roads: {', '.join(payload.blocked_roads) if payload.blocked_roads else 'None'}."
    )
    inc = Incident(
        report_code=code,
        title=f"Simulated {payload.hazard_type.title()} — {payload.area_name}",
        original_text=desc,
        translated_text=desc,
        original_language=payload.language,
        hazard_type=payload.hazard_type,
        urgency="high",
        status="verified",
        verification_state="simulated_verified",
        source_channel="simulation_lab",
        is_simulated=True,
        reporter_name="Disaster Simulation Lab",
        affected_population_estimate=payload.affected_population,
        assistance_requested="Simulated multi-agency response, relief order & safe routing",
        location_id=loc.id,
    )
    db.add(inc)
    db.flush()
    db.add(IncidentTimeline(
        incident_id=inc.id,
        event_type="simulation_started",
        actor=current_user.full_name if current_user else "Simulation Lab",
        title=f"Simulated {payload.hazard_type.upper()} scenario initiated",
        description=desc,
    ))
    db.commit()

    orch = coordinator.orchestrate(
        db,
        incident=inc,
        scenario_overrides={
            "blocked_roads": payload.blocked_roads,
            "warehouse_shortage_item": payload.warehouse_shortage_item,
        },
    )

    # Also assign recommended simulated vehicle if available
    rec_veh = orch["summary"].get("recommended_vehicle")
    if rec_veh:
        veh = db.query(Vehicle).filter(Vehicle.id == rec_veh["id"]).first()
        if veh and veh.status == "Available":
            veh.status = "Assigned"
            veh.assigned_incident_id = inc.id
            veh.destination_name = loc.name
            veh.destination_lat = loc.latitude
            veh.destination_lng = loc.longitude
            veh.delivery_status = "Simulated Simulation-Lab Assignment"
            db.commit()

    await ws_manager.broadcast("simulation_completed", {"incident_id": inc.id, "report_code": inc.report_code})
    return {
        "simulated": True,
        "incident_id": inc.id,
        "report_code": inc.report_code,
        "orchestration": orch,
    }


@router.get("/api/analytics")
def get_analytics(db: Session = Depends(get_db)):
    incidents = db.query(Incident).all()
    inventory = db.query(InventoryItem).all()
    orders = db.query(ReliefOrder).all()
    vehicles = db.query(Vehicle).all()
    shelters = db.query(Shelter).all()
    volunteers = db.query(Volunteer).all()
    comms = db.query(CommunicationApproval).all()
    logs = db.query(AgentExecutionLog).all()
    alerts = db.query(Alert).filter(Alert.is_active == True).all()  # noqa: E712

    by_hazard: Dict[str, int] = {}
    by_urgency: Dict[str, int] = {}
    by_status: Dict[str, int] = {}
    for inc in incidents:
        by_hazard[inc.hazard_type] = by_hazard.get(inc.hazard_type, 0) + 1
        by_urgency[inc.urgency] = by_urgency.get(inc.urgency, 0) + 1
        by_status[inc.status] = by_status.get(inc.status, 0) + 1

    shortages = [i for i in inventory if i.is_shortage]
    total_cap = sum(s.capacity for s in shelters)
    total_occ = sum(s.occupancy for s in shelters)

    return {
        "kpis": {
            "total_incidents": len(incidents),
            "active_emergencies": sum(1 for i in incidents if i.status != "resolved"),
            "pending_reports": sum(1 for i in incidents if i.verification_state == "unverified"),
            "verified_reports": sum(1 for i in incidents if i.verification_state in ("verified", "location_confirmed", "simulated_verified")),
            "active_warnings": len(alerts),
            "agent_executions": len(logs),
            "inventory_shortages": len(shortages),
            "relief_orders_total": len(orders),
            "vehicles_available": sum(1 for v in vehicles if v.status == "Available"),
            "vehicles_total": len(vehicles),
            "shelter_capacity": total_cap,
            "shelter_occupancy": total_occ,
            "volunteers_available": sum(1 for v in volunteers if v.availability == "Available"),
            "pending_dispatch_approvals": sum(1 for c in comms if c.status == "Awaiting Authorisation"),
        },
        "charts": {
            "by_hazard": [{"name": k, "count": v} for k, v in by_hazard.items()],
            "by_urgency": [{"name": k, "count": v} for k, v in by_urgency.items()],
            "by_status": [{"name": k, "count": v} for k, v in by_status.items()],
            "shelter_utilization": [
                {"name": s.name[:24], "occupancy": s.occupancy, "available": max(0, s.capacity - s.occupancy)}
                for s in shelters
            ],
        },
    }


@router.get("/api/audit-logs")
def list_audit_logs(
    limit: int = Query(default=60, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator")),
):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    return {
        "items": [
            {
                "id": r.id,
                "user_email": r.user_email,
                "action": r.action,
                "resource_type": r.resource_type,
                "resource_id": r.resource_id,
                "details": json.loads(r.details_json or "{}"),
                "ip_address": r.ip_address,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }
