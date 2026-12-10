import json
import uuid
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.agents.coordinator import coordinator
from app.core.deps import get_current_user_optional, require_roles, write_audit_log
from app.core.ws import ws_manager
from app.database.session import get_db
from app.integrations.whatsapp_service import push_whatsapp_status_update
from app.models.auth import User
from app.models.incident import Incident, IncidentTimeline, Location
from app.models.logistics import Vehicle
from app.schemas.common import IncidentAssign, IncidentCreate, IncidentUpdate
from app.services.translation import detect_language, translate_to_english

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])


def serialize_incident(inc: Incident) -> Dict[str, Any]:
    return {
        "id": inc.id,
        "report_code": inc.report_code,
        "client_report_id": inc.client_report_id,
        "recorded_offline_at": inc.recorded_offline_at,
        "title": inc.title,
        "original_text": inc.original_text,
        "translated_text": inc.translated_text,
        "original_language": inc.original_language,
        "hazard_type": inc.hazard_type,
        "urgency": inc.urgency,
        "status": inc.status,
        "verification_state": inc.verification_state,
        "source_channel": inc.source_channel,
        "is_simulated": inc.is_simulated,
        "is_sos": inc.is_sos,
        "reporter_name": inc.reporter_name,
        "reporter_phone": inc.reporter_phone,
        "reporter_lat": inc.reporter_lat,
        "reporter_lng": inc.reporter_lng,
        "affected_population_estimate": inc.affected_population_estimate,
        "assistance_requested": inc.assistance_requested,
        "confidence_score": inc.confidence_score,
        "missing_info": json.loads(inc.missing_info_json or "[]"),
        "assigned_responder_id": inc.assigned_responder_id,
        "duplicate_of_id": inc.duplicate_of_id,
        "location": {
            "id": inc.location.id,
            "name": inc.location.name,
            "address": inc.location.address,
            "district": inc.location.district,
            "state": inc.location.state,
            "country": inc.location.country,
            "latitude": inc.location.latitude,
            "longitude": inc.location.longitude,
            "is_simulated": inc.location.is_simulated,
            "confirmed_by_user": inc.location.confirmed_by_user,
        } if inc.location else None,
        "classifications": [
            {
                "id": c.id,
                "hazard_type": c.hazard_type,
                "sub_type": c.sub_type,
                "confidence": c.confidence,
                "classifier_source": c.classifier_source,
                "indicators": json.loads(c.indicators_json or "[]"),
                "created_at": c.created_at,
            }
            for c in inc.hazard_classifications
        ],
        "risk_assessments": [
            {
                "id": r.id,
                "risk_score": r.risk_score,
                "severity_level": r.severity_level,
                "affected_population_estimate": r.affected_population_estimate,
                "infrastructure_risk": r.infrastructure_risk,
                "recommendations": json.loads(r.recommendations_json or "[]"),
                "is_simulated": r.is_simulated,
                "created_at": r.created_at,
            }
            for r in inc.risk_assessments
        ],
        "timeline": [
            {
                "id": t.id,
                "event_type": t.event_type,
                "actor": t.actor,
                "title": t.title,
                "description": t.description,
                "metadata": json.loads(t.metadata_json or "{}"),
                "created_at": t.created_at,
            }
            for t in inc.timelines
        ],
        "created_at": inc.created_at,
        "updated_at": inc.updated_at,
    }


async def _create_or_sync_incident(
    payload: IncidentCreate,
    request: Request,
    db: Session,
    current_user: Optional[User],
) -> Dict[str, Any]:
    if payload.client_report_id:
        existing = (
            db.query(Incident)
            .options(
                joinedload(Incident.location),
                joinedload(Incident.hazard_classifications),
                joinedload(Incident.risk_assessments),
                joinedload(Incident.timelines),
            )
            .filter(Incident.client_report_id == payload.client_report_id)
            .first()
        )
        if existing:
            return {"incident": serialize_incident(existing), "orchestration": None, "already_synced": True}

    lang = detect_language(payload.description) if payload.original_language in ("auto", "", None) else payload.original_language
    translated_en, detected_lang = translate_to_english(payload.description, lang)

    loc = Location(
        name=payload.location.name,
        address=payload.location.address,
        district=payload.location.district,
        state=payload.location.state,
        country=payload.location.country,
        latitude=payload.location.latitude,
        longitude=payload.location.longitude,
        is_simulated=payload.location.is_simulated,
        confirmed_by_user=payload.location.confirmed_by_user,
    )
    db.add(loc)
    db.flush()

    code = f"RESQ-{uuid.uuid4().hex[:4].upper()}"
    title = payload.title or f"{'SOS ' if payload.is_sos else ''}{(payload.hazard_type or 'Emergency').replace('_', ' ').title()} at {loc.name}"
    inc = Incident(
        report_code=code,
        client_report_id=payload.client_report_id,
        recorded_offline_at=payload.recorded_offline_at,
        title=title,
        original_text=payload.description,
        translated_text=translated_en,
        original_language=detected_lang,
        hazard_type=payload.hazard_type or "unknown",
        urgency=payload.urgency or ("critical" if payload.is_sos else "medium"),
        status="reported",
        verification_state="location_confirmed" if loc.confirmed_by_user else "unverified",
        source_channel=payload.source_channel,
        is_simulated=payload.is_simulated,
        is_sos=payload.is_sos,
        reporter_user_id=current_user.id if current_user else None,
        reporter_name=payload.reporter_name or (current_user.full_name if current_user else "Public Reporter"),
        reporter_phone=payload.reporter_phone,
        reporter_lat=payload.reporter_lat,
        reporter_lng=payload.reporter_lng,
        affected_population_estimate=payload.affected_population_estimate,
        assistance_requested=payload.assistance_requested,
        location_id=loc.id,
    )
    db.add(inc)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        if payload.client_report_id:
            existing = (
                db.query(Incident)
                .options(
                    joinedload(Incident.location),
                    joinedload(Incident.hazard_classifications),
                    joinedload(Incident.risk_assessments),
                    joinedload(Incident.timelines),
                )
                .filter(Incident.client_report_id == payload.client_report_id)
                .first()
            )
            if existing:
                return {"incident": serialize_incident(existing), "orchestration": None, "already_synced": True}
        raise

    timeline_desc = f"Original ({detected_lang.upper()}): {payload.description}"
    if payload.recorded_offline_at:
        timeline_desc += f" | Recorded offline at {payload.recorded_offline_at} and synchronized on reconnect."

    db.add(IncidentTimeline(
        incident_id=inc.id,
        event_type="offline_synced" if payload.recorded_offline_at else "incident_reported",
        actor=inc.reporter_name or "Public Reporter",
        title=(
            f"Offline report synchronized via {payload.source_channel.upper()}"
            if payload.recorded_offline_at
            else f"Emergency report submitted via {payload.source_channel.upper()}"
        ),
        description=timeline_desc,
    ))
    write_audit_log(
        db,
        action="incident_created",
        resource_type="incident",
        resource_id=str(inc.id),
        details_json=json.dumps({
            "report_code": code,
            "channel": payload.source_channel,
            "client_report_id": payload.client_report_id,
        }),
        user=current_user,
        request=request,
    )
    db.commit()
    db.refresh(inc)

    orchestration = None
    if payload.run_agents:
        orchestration = coordinator.orchestrate(db, incident=inc)

    inc = (
        db.query(Incident)
        .options(
            joinedload(Incident.location),
            joinedload(Incident.hazard_classifications),
            joinedload(Incident.risk_assessments),
            joinedload(Incident.timelines),
        )
        .filter(Incident.id == inc.id)
        .first()
    )
    data = serialize_incident(inc)
    await ws_manager.broadcast("incident_created", {"id": inc.id, "report_code": inc.report_code, "hazard_type": inc.hazard_type})
    return {"incident": data, "orchestration": orchestration, "already_synced": False}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    return await _create_or_sync_incident(payload, request, db, current_user)


@router.post("/sync", status_code=status.HTTP_200_OK)
async def sync_offline_incident(
    payload: IncidentCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Idempotent endpoint for synchronizing IndexedDB-queued offline emergency reports."""
    return await _create_or_sync_incident(payload, request, db, current_user)


@router.get("")
def list_incidents(
    hazard_type: Optional[str] = Query(default=None),
    urgency: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Incident)
        .options(
            joinedload(Incident.location),
            joinedload(Incident.hazard_classifications),
            joinedload(Incident.risk_assessments),
            joinedload(Incident.timelines),
        )
        .order_by(Incident.created_at.desc())
    )
    if hazard_type:
        q = q.filter(Incident.hazard_type == hazard_type)
    if urgency:
        q = q.filter(Incident.urgency == urgency)
    if status_filter:
        q = q.filter(Incident.status == status_filter)
    rows = q.all()
    if search:
        s = search.lower()
        rows = [
            r for r in rows
            if s in r.report_code.lower()
            or s in r.title.lower()
            or s in r.translated_text.lower()
            or (r.location and s in r.location.name.lower())
        ]
    return {"items": [serialize_incident(r) for r in rows], "total": len(rows)}


@router.get("/{incident_id}")
def get_incident(incident_id: int, db: Session = Depends(get_db)):
    inc = (
        db.query(Incident)
        .options(
            joinedload(Incident.location),
            joinedload(Incident.hazard_classifications),
            joinedload(Incident.risk_assessments),
            joinedload(Incident.timelines),
        )
        .filter(Incident.id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    return serialize_incident(inc)


@router.patch("/{incident_id}")
async def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "responder", "coordinator")),
):
    inc = db.query(Incident).options(joinedload(Incident.location)).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    changes = {}
    for field in ("title", "hazard_type", "urgency", "status", "verification_state", "assistance_requested", "affected_population_estimate"):
        val = getattr(payload, field)
        if val is not None:
            setattr(inc, field, val)
            changes[field] = val
    if payload.confirmed_by_user is not None and inc.location:
        inc.location.confirmed_by_user = payload.confirmed_by_user
        changes["confirmed_by_user"] = payload.confirmed_by_user

    db.add(IncidentTimeline(
        incident_id=inc.id,
        event_type="incident_updated",
        actor=current_user.full_name,
        title="Incident updated by Command Centre",
        description=f"Updated fields: {', '.join(changes.keys())}",
        metadata_json=json.dumps(changes),
    ))
    if "status" in changes:
        push_whatsapp_status_update(db, inc, f"Status updated to {inc.status}.")
    write_audit_log(
        db,
        action="incident_updated",
        resource_type="incident",
        resource_id=str(inc.id),
        details_json=json.dumps(changes),
        user=current_user,
        request=request,
    )
    db.commit()
    await ws_manager.broadcast("incident_updated", {"id": inc.id, "status": inc.status})
    return get_incident(inc.id, db)


@router.post("/{incident_id}/verify")
async def verify_incident(
    incident_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "responder", "coordinator")),
):
    inc = db.query(Incident).options(joinedload(Incident.location)).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    inc.verification_state = "verified"
    if inc.status == "reported":
        inc.status = "verified"
    if inc.location:
        inc.location.confirmed_by_user = True

    db.add(IncidentTimeline(
        incident_id=inc.id,
        event_type="incident_verified",
        actor=current_user.full_name,
        title="Incident verified by Authorised Personnel",
        description="Location and hazard classification confirmed.",
    ))
    push_whatsapp_status_update(db, inc, "Your report has been verified by the Command Centre.")
    write_audit_log(
        db,
        action="incident_verified",
        resource_type="incident",
        resource_id=str(inc.id),
        user=current_user,
        request=request,
    )
    db.commit()
    await ws_manager.broadcast("incident_verified", {"id": inc.id, "report_code": inc.report_code})
    return get_incident(inc.id, db)


@router.post("/{incident_id}/assign")
async def assign_incident(
    incident_id: int,
    payload: IncidentAssign,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "responder", "coordinator")),
):
    inc = db.query(Incident).options(joinedload(Incident.location)).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    assigned_parts = []
    if payload.responder_id:
        inc.assigned_responder_id = payload.responder_id
        assigned_parts.append(f"Responder #{payload.responder_id}")

    if payload.vehicle_id:
        veh = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
        if not veh:
            raise HTTPException(status_code=404, detail="Vehicle not found")
        veh.status = "Assigned"
        veh.assigned_incident_id = inc.id
        veh.destination_name = inc.location.name if inc.location else "Incident Site"
        veh.destination_lat = inc.location.latitude if inc.location else None
        veh.destination_lng = inc.location.longitude if inc.location else None
        veh.delivery_status = "Assigned (Simulated Dispatch)"
        assigned_parts.append(f"Vehicle {veh.vehicle_code}")

    if inc.status in ("reported", "verified"):
        inc.status = "dispatched"

    db.add(IncidentTimeline(
        incident_id=inc.id,
        event_type="rescue_assigned",
        actor=current_user.full_name,
        title="Rescue Team / Simulated Vehicle Assigned",
        description=f"Assigned: {', '.join(assigned_parts) or 'Command Team'}. {payload.notes or ''}".strip(),
    ))
    push_whatsapp_status_update(db, inc, f"Rescue assignment active ({', '.join(assigned_parts) or 'Rescue Team'}).")
    write_audit_log(
        db,
        action="incident_assigned",
        resource_type="incident",
        resource_id=str(inc.id),
        details_json=json.dumps({"responder_id": payload.responder_id, "vehicle_id": payload.vehicle_id}),
        user=current_user,
        request=request,
    )
    db.commit()
    await ws_manager.broadcast("incident_assigned", {"id": inc.id, "status": inc.status})
    return get_incident(inc.id, db)


@router.delete("/{incident_id}")
def delete_incident(
    incident_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    code = inc.report_code
    db.delete(inc)
    write_audit_log(
        db,
        action="incident_deleted",
        resource_type="incident",
        resource_id=str(incident_id),
        details_json=json.dumps({"report_code": code}),
        user=current_user,
        request=request,
    )
    db.commit()
    return {"deleted": True, "id": incident_id}
