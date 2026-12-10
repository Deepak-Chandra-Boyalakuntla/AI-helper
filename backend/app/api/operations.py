import json
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles, write_audit_log
from app.core.ws import ws_manager
from app.database.session import get_db
from app.integrations.whatsapp_service import push_whatsapp_status_update
from app.models.alert import Alert, CommunicationApproval, EmergencyContact
from app.models.auth import User
from app.models.community import Shelter, Volunteer
from app.models.incident import Incident, IncidentTimeline
from app.models.logistics import Route, Vehicle, Warehouse
from app.schemas.common import (
    AlertCreate,
    ShelterCreate,
    ShelterUpdate,
    VolunteerCreate,
    VolunteerUpdate,
)

router = APIRouter(tags=["Operations, Map, Shelters & Comms"])


@router.get("/api/alerts")
def list_alerts(db: Session = Depends(get_db)):
    rows = db.query(Alert).order_by(Alert.issued_at.desc()).all()
    return {
        "items": [
            {
                "id": a.id,
                "alert_code": a.alert_code,
                "title": a.title,
                "message": a.message,
                "message_te": a.message_te,
                "message_hi": a.message_hi,
                "hazard_type": a.hazard_type,
                "severity": a.severity,
                "source_type": a.source_type,
                "source_name": a.source_name,
                "area_name": a.area_name,
                "latitude": a.latitude,
                "longitude": a.longitude,
                "radius_km": a.radius_km,
                "is_active": a.is_active,
                "issued_at": a.issued_at,
            }
            for a in rows
        ],
        "total": len(rows),
    }


@router.post("/api/alerts", status_code=status.HTTP_201_CREATED)
async def create_alert(
    payload: AlertCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    alert = Alert(
        alert_code=f"ALT-{uuid.uuid4().hex[:6].upper()}",
        title=payload.title,
        message=payload.message,
        message_te=payload.message_te,
        message_hi=payload.message_hi,
        hazard_type=payload.hazard_type,
        severity=payload.severity,
        source_type=payload.source_type,
        source_name=payload.source_name,
        area_name=payload.area_name,
        latitude=payload.latitude,
        longitude=payload.longitude,
        radius_km=payload.radius_km,
        is_active=True,
    )
    db.add(alert)
    write_audit_log(db, "alert_created", "alert", alert.alert_code, user=current_user, request=request)
    db.commit()
    db.refresh(alert)
    await ws_manager.broadcast("alert_created", {"alert_code": alert.alert_code, "hazard_type": alert.hazard_type})
    return {"id": alert.id, "alert_code": alert.alert_code, "title": alert.title}


@router.get("/api/map/incidents")
def map_incidents(db: Session = Depends(get_db)):
    rows = db.query(Incident).options(joinedload(Incident.location)).all()
    return {
        "items": [
            {
                "id": i.id,
                "report_code": i.report_code,
                "title": i.title,
                "hazard_type": i.hazard_type,
                "urgency": i.urgency,
                "status": i.status,
                "verification_state": i.verification_state,
                "is_simulated": i.is_simulated,
                "latitude": i.location.latitude,
                "longitude": i.location.longitude,
                "location_name": i.location.name,
                "confirmed_by_user": i.location.confirmed_by_user,
                "affected_population_estimate": i.affected_population_estimate,
            }
            for i in rows
            if i.location is not None
        ]
    }


@router.get("/api/map/shelters")
def map_shelters(db: Session = Depends(get_db)):
    rows = db.query(Shelter).all()
    return {
        "items": [
            {
                "id": s.id,
                "name": s.name,
                "latitude": s.latitude,
                "longitude": s.longitude,
                "capacity": s.capacity,
                "occupancy": s.occupancy,
                "available_beds": max(0, s.capacity - s.occupancy),
                "status": s.status,
                "is_simulated": s.is_simulated,
            }
            for s in rows
        ]
    }


@router.get("/api/map/resources")
def map_resources(db: Session = Depends(get_db)):
    warehouses = db.query(Warehouse).all()
    vehicles = db.query(Vehicle).all()
    routes = db.query(Route).all()
    closures = []
    for r in routes:
        for c in json.loads(r.road_closures_json or "[]"):
            closures.append(c)

    return {
        "warehouses": [
            {
                "id": w.id,
                "name": w.name,
                "code": w.code,
                "latitude": w.latitude,
                "longitude": w.longitude,
                "is_simulated": w.is_simulated,
            }
            for w in warehouses
        ],
        "vehicles": [
            {
                "id": v.id,
                "vehicle_code": v.vehicle_code,
                "name": v.name,
                "vehicle_type": v.vehicle_type,
                "status": v.status,
                "latitude": v.current_lat,
                "longitude": v.current_lng,
                "destination_name": v.destination_name,
                "destination_lat": v.destination_lat,
                "destination_lng": v.destination_lng,
                "is_simulated": v.is_simulated,
            }
            for v in vehicles
        ],
        "road_closures": closures,
        "routes": [
            {
                "id": r.id,
                "route_code": r.route_code,
                "waypoints": json.loads(r.waypoints_json or "[]"),
                "origin_name": r.origin_name,
                "dest_name": r.dest_name,
                "is_simulated": r.is_simulated,
            }
            for r in routes
        ],
    }


@router.get("/api/shelters")
def list_shelters(db: Session = Depends(get_db)):
    rows = db.query(Shelter).order_by(Shelter.id.asc()).all()
    return {
        "items": [
            {
                "id": s.id,
                "name": s.name,
                "address": s.address,
                "district": s.district,
                "latitude": s.latitude,
                "longitude": s.longitude,
                "capacity": s.capacity,
                "occupancy": s.occupancy,
                "available_beds": max(0, s.capacity - s.occupancy),
                "facilities": json.loads(s.facilities_json or "[]"),
                "status": s.status,
                "contact_phone": s.contact_phone,
                "is_simulated": s.is_simulated,
                "last_updated": s.last_updated,
            }
            for s in rows
        ]
    }


@router.post("/api/shelters", status_code=status.HTTP_201_CREATED)
def create_shelter(
    payload: ShelterCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    s = Shelter(
        name=payload.name,
        address=payload.address,
        district=payload.district,
        latitude=payload.latitude,
        longitude=payload.longitude,
        capacity=payload.capacity,
        occupancy=payload.occupancy,
        facilities_json=json.dumps(payload.facilities),
        status=payload.status,
        contact_phone=payload.contact_phone,
        is_simulated=payload.is_simulated,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "name": s.name, "status": s.status}


@router.patch("/api/shelters/{shelter_id}")
def update_shelter(
    shelter_id: int,
    payload: ShelterUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    s = db.query(Shelter).filter(Shelter.id == shelter_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Shelter not found")
    if payload.occupancy is not None:
        s.occupancy = min(payload.occupancy, s.capacity)
    if payload.status is not None:
        s.status = payload.status
    if payload.facilities is not None:
        s.facilities_json = json.dumps(payload.facilities)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "occupancy": s.occupancy, "status": s.status}


@router.get("/api/volunteers")
def list_volunteers(db: Session = Depends(get_db)):
    rows = db.query(Volunteer).order_by(Volunteer.id.asc()).all()
    return {
        "items": [
            {
                "id": v.id,
                "full_name": v.full_name,
                "phone_masked": v.phone_masked,
                "skills": json.loads(v.skills_json or "[]"),
                "availability": v.availability,
                "assigned_incident_id": v.assigned_incident_id,
                "assigned_shelter_id": v.assigned_shelter_id,
                "task_status": v.task_status,
                "district": v.district,
                "created_at": v.created_at,
            }
            for v in rows
        ]
    }


@router.post("/api/volunteers", status_code=status.HTTP_201_CREATED)
def create_volunteer(payload: VolunteerCreate, db: Session = Depends(get_db)):
    # Protect PII: store masked phone number
    raw_phone = payload.phone.strip()
    masked = f"******{raw_phone[-4:]}" if len(raw_phone) >= 4 else "******0000"
    v = Volunteer(
        full_name=payload.full_name,
        phone_masked=masked,
        skills_json=json.dumps(payload.skills),
        availability=payload.availability,
        district=payload.district,
        task_status="Standby",
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return {"id": v.id, "full_name": v.full_name, "phone_masked": v.phone_masked}


@router.patch("/api/volunteers/{volunteer_id}")
def update_volunteer(
    volunteer_id: int,
    payload: VolunteerUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    v = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Volunteer not found")
    for f in ("availability", "assigned_incident_id", "assigned_shelter_id", "task_status"):
        val = getattr(payload, f)
        if val is not None:
            setattr(v, f, val)
    db.commit()
    return {"id": v.id, "availability": v.availability, "task_status": v.task_status}


@router.get("/api/emergency-contacts")
def list_emergency_contacts(db: Session = Depends(get_db)):
    rows = db.query(EmergencyContact).order_by(EmergencyContact.category.asc()).all()
    return {
        "items": [
            {
                "id": c.id,
                "category": c.category,
                "organization_name": c.organization_name,
                "phone": c.phone,
                "alt_phone": c.alt_phone,
                "jurisdiction": c.jurisdiction,
                "source": c.source,
                "verification_date": c.verification_date,
                "is_demo": c.is_demo,
            }
            for c in rows
        ]
    }


@router.get("/api/communications")
def list_communications(db: Session = Depends(get_db)):
    rows = db.query(CommunicationApproval).order_by(CommunicationApproval.created_at.desc()).all()
    inc_map = {i.id: i.report_code for i in db.query(Incident).all()}
    return {
        "items": [
            {
                "id": c.id,
                "incident_id": c.incident_id,
                "report_code": inc_map.get(c.incident_id),
                "target_category": c.target_category,
                "target_organization": c.target_organization,
                "channel": c.channel,
                "payload": json.loads(c.payload_json or "{}"),
                "status": c.status,
                "approved_by_user_id": c.approved_by_user_id,
                "is_simulated": c.is_simulated,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            }
            for c in rows
        ]
    }


@router.post("/api/communications/{comm_id}/approve")
async def approve_communication(
    comm_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator")),
):
    c = db.query(CommunicationApproval).filter(CommunicationApproval.id == comm_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Communication record not found")

    c.status = "Sent"
    c.approved_by_user_id = current_user.id

    inc = db.query(Incident).filter(Incident.id == c.incident_id).first()
    if inc:
        if inc.status in ("reported", "verified"):
            inc.status = "dispatched"
            inc.verification_state = "verified"
        db.add(IncidentTimeline(
            incident_id=inc.id,
            event_type="dispatch_approved",
            actor=current_user.full_name,
            title=f"Simulated dispatch approved -> {c.target_organization}",
            description=f"Communication status changed to Sent (Simulated Dispatch). Real emergency services are not contacted automatically.",
        ))
        push_whatsapp_status_update(
            db,
            inc,
            f"Admin approved simulated dispatch to {c.target_organization}. Rescue coordination is underway.",
        )

    write_audit_log(
        db,
        action="communication_approved",
        resource_type="communication_approval",
        resource_id=str(c.id),
        details_json=json.dumps({"target": c.target_organization, "simulated": True}),
        user=current_user,
        request=request,
    )
    db.commit()
    await ws_manager.broadcast("communication_approved", {"id": c.id, "incident_id": c.incident_id, "status": c.status})
    return {"id": c.id, "status": c.status, "is_simulated": c.is_simulated}
