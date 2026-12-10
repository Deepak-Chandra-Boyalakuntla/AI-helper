import json
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.deps import require_roles, write_audit_log
from app.core.ws import ws_manager
from app.database.session import get_db
from app.integrations.whatsapp_service import push_whatsapp_status_update
from app.models.auth import User
from app.models.incident import Incident, IncidentTimeline
from app.models.logistics import InventoryItem, ReliefOrder, Route, Vehicle, Warehouse
from app.schemas.common import (
    InventoryCreate,
    InventoryUpdate,
    ReliefOrderCreate,
    ReliefOrderUpdate,
    VehicleCreate,
    VehicleUpdate,
)

router = APIRouter(tags=["Logistics & Supply Chain"])


@router.get("/api/warehouses")
def list_warehouses(db: Session = Depends(get_db)):
    rows = db.query(Warehouse).order_by(Warehouse.id.asc()).all()
    return {
        "items": [
            {
                "id": w.id,
                "name": w.name,
                "code": w.code,
                "address": w.address,
                "district": w.district,
                "latitude": w.latitude,
                "longitude": w.longitude,
                "is_simulated": w.is_simulated,
                "manager_name": w.manager_name,
            }
            for w in rows
        ]
    }


@router.get("/api/inventory")
def list_inventory(
    category: Optional[str] = Query(default=None),
    shortage_only: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    q = db.query(InventoryItem).order_by(InventoryItem.id.asc())
    if category:
        q = q.filter(InventoryItem.category == category)
    if shortage_only:
        q = q.filter(InventoryItem.is_shortage == True)  # noqa: E712
    items = q.all()
    wh_map = {w.id: w.name for w in db.query(Warehouse).all()}
    return {
        "items": [
            {
                "id": i.id,
                "warehouse_id": i.warehouse_id,
                "warehouse_name": wh_map.get(i.warehouse_id, "Warehouse"),
                "item_name": i.item_name,
                "category": i.category,
                "unit": i.unit,
                "quantity_available": i.quantity_available,
                "quantity_allocated": i.quantity_allocated,
                "reorder_threshold": i.reorder_threshold,
                "is_shortage": i.is_shortage,
                "updated_at": i.updated_at,
            }
            for i in items
        ],
        "total": len(items),
    }


@router.post("/api/inventory", status_code=status.HTTP_201_CREATED)
def create_inventory_item(
    payload: InventoryCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    item = InventoryItem(
        warehouse_id=payload.warehouse_id,
        item_name=payload.item_name,
        category=payload.category,
        unit=payload.unit,
        quantity_available=payload.quantity_available,
        quantity_allocated=payload.quantity_allocated,
        reorder_threshold=payload.reorder_threshold,
        is_shortage=payload.quantity_available <= payload.reorder_threshold,
    )
    db.add(item)
    db.flush()
    write_audit_log(db, "inventory_created", "inventory", str(item.id), user=current_user, request=request)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "warehouse_id": item.warehouse_id,
        "item_name": item.item_name,
        "category": item.category,
        "unit": item.unit,
        "quantity_available": item.quantity_available,
        "quantity_allocated": item.quantity_allocated,
        "reorder_threshold": item.reorder_threshold,
        "is_shortage": item.is_shortage,
    }


@router.patch("/api/inventory/{item_id}")
def update_inventory_item(
    item_id: int,
    payload: InventoryUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    if payload.quantity_available is not None:
        item.quantity_available = payload.quantity_available
    if payload.quantity_allocated is not None:
        item.quantity_allocated = payload.quantity_allocated
    if payload.reorder_threshold is not None:
        item.reorder_threshold = payload.reorder_threshold
    item.is_shortage = item.quantity_available <= item.reorder_threshold
    write_audit_log(db, "inventory_updated", "inventory", str(item.id), user=current_user, request=request)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "warehouse_id": item.warehouse_id,
        "item_name": item.item_name,
        "category": item.category,
        "unit": item.unit,
        "quantity_available": item.quantity_available,
        "quantity_allocated": item.quantity_allocated,
        "reorder_threshold": item.reorder_threshold,
        "is_shortage": item.is_shortage,
    }


@router.get("/api/relief-orders")
def list_relief_orders(db: Session = Depends(get_db)):
    orders = db.query(ReliefOrder).order_by(ReliefOrder.created_at.desc()).all()
    wh_map = {w.id: w.name for w in db.query(Warehouse).all()}
    inc_map = {i.id: i.report_code for i in db.query(Incident).all()}
    veh_map = {v.id: v.vehicle_code for v in db.query(Vehicle).all()}
    return {
        "items": [
            {
                "id": o.id,
                "order_code": o.order_code,
                "incident_id": o.incident_id,
                "incident_code": inc_map.get(o.incident_id) if o.incident_id else None,
                "warehouse_id": o.warehouse_id,
                "warehouse_name": wh_map.get(o.warehouse_id, "Warehouse"),
                "item_id": o.item_id,
                "item_name": o.item_name,
                "quantity_requested": o.quantity_requested,
                "quantity_approved": o.quantity_approved,
                "priority_score": o.priority_score,
                "priority_reason": o.priority_reason,
                "status": o.status,
                "vehicle_id": o.vehicle_id,
                "vehicle_code": veh_map.get(o.vehicle_id) if o.vehicle_id else None,
                "is_simulated": o.is_simulated,
                "created_at": o.created_at,
                "updated_at": o.updated_at,
            }
            for o in orders
        ],
        "total": len(orders),
    }


@router.post("/api/relief-orders", status_code=status.HTTP_201_CREATED)
async def create_relief_order(
    payload: ReliefOrderCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    item = db.query(InventoryItem).filter(InventoryItem.id == payload.item_id).first() if payload.item_id else None
    item_name = payload.item_name or (item.item_name if item else "Emergency Relief Kit")
    inc = db.query(Incident).filter(Incident.id == payload.incident_id).first() if payload.incident_id else None
    priority = 88.0 if (inc and inc.urgency in ("critical", "high")) else 60.0

    order = ReliefOrder(
        order_code=f"RO-{uuid.uuid4().hex[:6].upper()}",
        incident_id=payload.incident_id,
        warehouse_id=payload.warehouse_id,
        item_id=item.id if item else None,
        item_name=item_name,
        quantity_requested=payload.quantity_requested,
        quantity_approved=0,
        priority_score=priority,
        priority_reason=f"Created by {current_user.full_name} for {inc.report_code if inc else 'general reserve'}",
        status="Requested",
        is_simulated=payload.is_simulated,
    )
    db.add(order)
    db.flush()
    if inc:
        db.add(IncidentTimeline(
            incident_id=inc.id,
            event_type="relief_order_created",
            actor=current_user.full_name,
            title=f"Relief order {order.order_code} requested",
            description=f"{payload.quantity_requested} x {item_name} from {wh.name}",
        ))
    write_audit_log(db, "relief_order_created", "relief_order", str(order.id), user=current_user, request=request)
    db.commit()
    await ws_manager.broadcast("relief_order_created", {"id": order.id, "order_code": order.order_code})
    return {"id": order.id, "order_code": order.order_code, "status": order.status}


@router.patch("/api/relief-orders/{order_id}")
async def update_relief_order(
    order_id: int,
    payload: ReliefOrderUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    order = db.query(ReliefOrder).filter(ReliefOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Relief order not found")

    valid_statuses = ["Requested", "Approved", "Packed", "Dispatched", "In Transit", "Delivered"]
    if payload.status:
        if payload.status not in valid_statuses:
            raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of {valid_statuses}")
        if payload.status in ("Approved", "Dispatched") and current_user.role.name not in ("admin", "coordinator"):
            raise HTTPException(status_code=403, detail="Only admin or coordinator can approve or dispatch relief orders")

        # Allocate stock when transitioning to Approved for the first time
        if payload.status == "Approved" and order.status == "Requested" and order.item_id:
            item = db.query(InventoryItem).filter(InventoryItem.id == order.item_id).first()
            qty = payload.quantity_approved or order.quantity_requested
            if item:
                alloc = min(qty, item.quantity_available)
                item.quantity_available -= alloc
                item.quantity_allocated += alloc
                item.is_shortage = item.quantity_available <= item.reorder_threshold
                order.quantity_approved = alloc
            order.approved_by_user_id = current_user.id

        order.status = payload.status

    if payload.quantity_approved is not None:
        order.quantity_approved = payload.quantity_approved

    if payload.vehicle_id is not None:
        veh = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
        if not veh:
            raise HTTPException(status_code=404, detail="Vehicle not found")
        order.vehicle_id = veh.id
        veh.status = "In Transit" if order.status in ("Dispatched", "In Transit") else "Assigned"
        veh.assigned_incident_id = order.incident_id
        veh.delivery_status = f"Order {order.order_code}: {order.status} (Simulated)"

    if order.incident_id:
        inc = db.query(Incident).filter(Incident.id == order.incident_id).first()
        if inc:
            db.add(IncidentTimeline(
                incident_id=inc.id,
                event_type="relief_order_updated",
                actor=current_user.full_name,
                title=f"Relief order {order.order_code} -> {order.status}",
                description=f"Item: {order.item_name} (approved qty: {order.quantity_approved or order.quantity_requested})",
            ))
            push_whatsapp_status_update(db, inc, f"Relief order {order.order_code} ({order.item_name}) is now {order.status}.")

    write_audit_log(
        db,
        action="relief_order_updated",
        resource_type="relief_order",
        resource_id=str(order.id),
        details_json=json.dumps({"status": order.status, "vehicle_id": order.vehicle_id}),
        user=current_user,
        request=request,
    )
    db.commit()
    await ws_manager.broadcast("relief_order_updated", {"id": order.id, "status": order.status})
    return {
        "id": order.id,
        "order_code": order.order_code,
        "status": order.status,
        "quantity_approved": order.quantity_approved,
        "vehicle_id": order.vehicle_id,
    }


@router.get("/api/vehicles")
def list_vehicles(db: Session = Depends(get_db)):
    rows = db.query(Vehicle).order_by(Vehicle.id.asc()).all()
    return {
        "items": [
            {
                "id": v.id,
                "vehicle_code": v.vehicle_code,
                "name": v.name,
                "vehicle_type": v.vehicle_type,
                "status": v.status,
                "current_lat": v.current_lat,
                "current_lng": v.current_lng,
                "destination_name": v.destination_name,
                "destination_lat": v.destination_lat,
                "destination_lng": v.destination_lng,
                "delivery_status": v.delivery_status,
                "assigned_incident_id": v.assigned_incident_id,
                "is_simulated": v.is_simulated,
                "updated_at": v.updated_at,
            }
            for v in rows
        ]
    }


@router.post("/api/vehicles", status_code=status.HTTP_201_CREATED)
def create_vehicle(
    payload: VehicleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    veh = Vehicle(
        vehicle_code=payload.vehicle_code,
        name=payload.name,
        vehicle_type=payload.vehicle_type,
        status=payload.status,
        current_lat=payload.current_lat,
        current_lng=payload.current_lng,
        delivery_status="Standby (Simulated)",
        is_simulated=payload.is_simulated,
    )
    db.add(veh)
    db.commit()
    db.refresh(veh)
    return {"id": veh.id, "vehicle_code": veh.vehicle_code, "status": veh.status}


@router.patch("/api/vehicles/{vehicle_id}")
def update_vehicle(
    vehicle_id: int,
    payload: VehicleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "coordinator", "responder")),
):
    veh = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    for f in ("status", "current_lat", "current_lng", "destination_name", "destination_lat", "destination_lng", "delivery_status", "assigned_incident_id"):
        val = getattr(payload, f)
        if val is not None:
            setattr(veh, f, val)
    db.commit()
    db.refresh(veh)
    return {"id": veh.id, "vehicle_code": veh.vehicle_code, "status": veh.status, "delivery_status": veh.delivery_status}


@router.get("/api/routes")
def list_routes(db: Session = Depends(get_db)):
    rows = db.query(Route).order_by(Route.created_at.desc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "route_code": r.route_code,
                "vehicle_id": r.vehicle_id,
                "incident_id": r.incident_id,
                "origin_name": r.origin_name,
                "origin_lat": r.origin_lat,
                "origin_lng": r.origin_lng,
                "dest_name": r.dest_name,
                "dest_lat": r.dest_lat,
                "dest_lng": r.dest_lng,
                "waypoints": json.loads(r.waypoints_json or "[]"),
                "road_closures": json.loads(r.road_closures_json or "[]"),
                "status": r.status,
                "notes": r.notes,
                "is_simulated": r.is_simulated,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }
