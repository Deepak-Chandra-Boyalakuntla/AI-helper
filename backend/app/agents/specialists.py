import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.agents.base import BaseAgent, IncidentContext, haversine_km
from app.integrations.external_feeds import fetch_earthquake_feed, fetch_weather_snapshot
from app.models.alert import Alert, CommunicationApproval, EmergencyContact
from app.models.community import Shelter, Volunteer
from app.models.incident import (
    HazardClassification,
    Incident,
    IncidentTimeline,
    Location,
    RiskAssessment,
)
from app.models.logistics import InventoryItem, ReliefOrder, Route, Vehicle, Warehouse
from app.services.llm_client import call_llm_json


HAZARD_KEYWORDS: Dict[str, List[str]] = {
    "flood": ["flood", "flooding", "waterlog", "inundat", "river", "dam", "submerged", "boat", "వరద", "बाढ़", "water entering"],
    "cyclone": ["cyclone", "hurricane", "typhoon", "storm surge", "coastal gale", "తుఫాను", "चक्रवात"],
    "storm": ["storm", "thunderstorm", "lightning", "hail", "squall", "rainstorm", "వర్షం", "तूफान"],
    "tornado": ["tornado", "twister", "funnel cloud", "whirlwind"],
    "fire": ["fire", "smoke", "blaze", "wildfire", "burning", "flames", "అగ్ని", "మంటలు", "आग"],
    "earthquake": ["earthquake", "tremor", "seismic", "quake", "aftershock", "భూకంపం", "भूकंप"],
    "landslide": ["landslide", "mudslide", "rockfall", "slope collapse", "కొండచరియలు", "भूस्खलन"],
    "tsunami": ["tsunami", "tidal wave", "sea surge", "సునామీ", "सुनामी"],
    "industrial_accident": ["chemical", "gas leak", "toxic", "factory", "industrial", "explosion", "spill"],
    "water_emergency": ["drowning", "capsized", "swept away", "canal", "well rescue", "water rescue"],
}


class WeatherMonitoringAgent(BaseAgent):
    agent_key = "weather_monitoring"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        snap = fetch_weather_snapshot(ctx.latitude, ctx.longitude)
        ctx.weather_data = snap
        rain = float(snap.get("rain_mm") or 0.0)
        wind = float(snap.get("wind_speed_kmh") or 0.0)
        advisory = "Severe rainfall & wind risk" if (rain >= 30 or wind >= 45) else "Moderate weather watch"
        return {
            "source": snap["source"],
            "mode": snap["mode"],
            "temperature_c": snap.get("temperature_c"),
            "rain_mm": rain,
            "wind_speed_kmh": wind,
            "advisory": advisory,
            "_reasoning": f"Evaluated weather snapshot ({snap['source']}): rain={rain}mm, wind={wind}km/h.",
        }


class HazardDetectionAgent(BaseAgent):
    agent_key = "hazard_detection"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        combined = f"{ctx.text} {ctx.original_text}".lower()
        llm_res = call_llm_json(
            "You are a multi-hazard classifier. Return JSON with hazard_type (one of flood, cyclone, storm, tornado, fire, earthquake, landslide, tsunami, industrial_accident, water_emergency), confidence (0-1), urgency (low, medium, high, critical), indicators (list of strings), assistance_requested (string).",
            f"Report: {ctx.text}\nOriginal: {ctx.original_text}",
        )
        mode = "rule_based"
        if llm_res and llm_res.get("hazard_type") in HAZARD_KEYWORDS:
            hazard = llm_res["hazard_type"]
            confidence = float(llm_res.get("confidence", 0.86))
            indicators = list(llm_res.get("indicators", []))
            mode = "llm"
            if llm_res.get("assistance_requested"):
                ctx.assistance_requested = str(llm_res["assistance_requested"])
        else:
            scores: Dict[str, List[str]] = {}
            for h_type, kws in HAZARD_KEYWORDS.items():
                matched = [kw for kw in kws if kw in combined]
                if matched:
                    scores[h_type] = matched
            if ctx.incident and ctx.incident.hazard_type in HAZARD_KEYWORDS and not scores:
                hazard = ctx.incident.hazard_type
                indicators = ["user_selected_hazard"]
                confidence = 0.80
            elif scores:
                hazard = max(scores.keys(), key=lambda k: len(scores[k]))
                indicators = scores[hazard]
                confidence = min(0.96, 0.72 + 0.07 * len(indicators))
            else:
                hazard = ctx.incident.hazard_type if (ctx.incident and ctx.incident.hazard_type != "unknown") else "flood"
                indicators = ["fallback_context"]
                confidence = 0.58

        ctx.detected_hazard = hazard
        ctx.hazard_confidence = round(confidence, 2)
        ctx.hazard_indicators = indicators

        # Extract requested assistance keywords
        needs = []
        for k, label in [
            ("boat", "Rescue Boat"), ("water", "Drinking Water"), ("food", "Food Packets"),
            ("medic", "Medical Aid"), ("ambulance", "Ambulance"), ("fire", "Fire Tender"),
            ("shelter", "Evacuation Shelter"), ("rescue", "Rescue Team"),
        ]:
            if k in combined:
                needs.append(label)
        if needs and not ctx.assistance_requested:
            ctx.assistance_requested = ", ".join(needs)

        if ctx.incident:
            db.add(HazardClassification(
                incident_id=ctx.incident.id,
                hazard_type=hazard,
                sub_type=f"{hazard}_emergency",
                confidence=ctx.hazard_confidence,
                classifier_source=mode,
                indicators_json=json.dumps(indicators),
            ))

        return {
            "hazard_type": hazard,
            "confidence": ctx.hazard_confidence,
            "indicators": indicators,
            "assistance_requested": ctx.assistance_requested or "Emergency assessment",
            "_mode": mode,
            "_reasoning": f"Classified hazard as '{hazard}' (confidence {ctx.hazard_confidence}) from indicators: {indicators}.",
        }


class MisinformationDetectionAgent(BaseAgent):
    agent_key = "misinformation_detection"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        combined = f"{ctx.text} {ctx.original_text}".lower()
        flags: List[str] = []
        if "earthquake" in combined and any(w in combined for w in ["predict", "tomorrow at", "exact time", "100% sure"]):
            flags.append("Claimed earthquake prediction detected: scientifically impossible; earthquakes cannot be accurately predicted by AI.")
        if len(ctx.text.strip()) < 10:
            flags.append("Very short report text; requires human verification or follow-up details.")
        if ctx.duplicate_incident_id:
            flags.append(f"Possible duplicate of existing incident #{ctx.duplicate_incident_id}.")
        ctx.misinformation_flags = flags
        return {
            "credibility_status": "needs_review" if flags else "plausible",
            "flags": flags,
            "_reasoning": "Checked report against scientific guardrails (no earthquake prediction claims) and completeness heuristics.",
        }


class LocationVerificationAgent(BaseAgent):
    agent_key = "location_verification"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        missing: List[str] = []
        if not ctx.location_name or ctx.location_name.lower() == "unknown location":
            missing.append("Specific landmark or street address")

        reporter_distance_km = None
        if ctx.reporter_lat is not None and ctx.reporter_lng is not None:
            reporter_distance_km = round(
                haversine_km(ctx.reporter_lat, ctx.reporter_lng, ctx.latitude, ctx.longitude), 2
            )

        # Duplicate detection within 3 km & last 6 hours & same hazard
        cutoff = datetime.now(timezone.utc) - timedelta(hours=6)
        recent = (
            db.query(Incident)
            .join(Location, Incident.location_id == Location.id)
            .filter(Incident.created_at >= cutoff)
            .all()
        )
        duplicate_of = None
        for inc in recent:
            if ctx.incident and inc.id == ctx.incident.id:
                continue
            if inc.location and inc.hazard_type == ctx.detected_hazard:
                dist = haversine_km(ctx.latitude, ctx.longitude, inc.location.latitude, inc.location.longitude)
                if dist <= 2.5:
                    duplicate_of = inc.id
                    break

        ctx.duplicate_incident_id = duplicate_of
        if ctx.incident and duplicate_of and not ctx.incident.duplicate_of_id:
            ctx.incident.duplicate_of_id = duplicate_of
        if ctx.incident and ctx.incident.location and not ctx.incident.location.confirmed_by_user:
            missing.append("Reporter confirmation of affected coordinates")

        ctx.missing_info = list(dict.fromkeys(ctx.missing_info + missing))
        return {
            "verified_coordinates": {"lat": ctx.latitude, "lng": ctx.longitude},
            "location_name": ctx.location_name,
            "reporter_vs_incident_distance_km": reporter_distance_km,
            "duplicate_incident_id": duplicate_of,
            "missing_info": ctx.missing_info,
            "_reasoning": f"Validated coordinates ({ctx.latitude:.4f}, {ctx.longitude:.4f}) and checked 2.5km/6h duplicate window (match={duplicate_of}).",
        }


class RiskAssessmentAgent(BaseAgent):
    agent_key = "risk_assessment"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        combined = f"{ctx.text} {ctx.original_text}".lower()
        base_scores = {
            "tsunami": 90, "earthquake": 85, "cyclone": 82, "flood": 76,
            "fire": 78, "industrial_accident": 80, "landslide": 74,
            "tornado": 82, "water_emergency": 72, "storm": 58,
        }
        score = float(base_scores.get(ctx.detected_hazard, 60))
        if any(w in combined for w in ["trapped", "sos", "critical", "children", "elderly", "entering houses", "చిక్కుకున్నారు", "फंसे"]):
            score += 12
        if float(ctx.weather_data.get("rain_mm") or 0) > 35:
            score += 6
        if ctx.incident and ctx.incident.is_sos:
            score = max(score, 90.0)
        score = min(99.0, round(score, 1))

        if score >= 85:
            urgency = "critical"
        elif score >= 70:
            urgency = "high"
        elif score >= 45:
            urgency = "medium"
        else:
            urgency = "low"

        # Estimate affected population if not provided
        nums = re.findall(r"\b(\d{1,4})\s*(people|families|persons|ప్రజలు|लोग)\b", combined)
        if ctx.incident and ctx.incident.affected_population_estimate:
            pop = ctx.incident.affected_population_estimate
        elif nums:
            n = int(nums[0][0])
            pop = n * 4 if "famil" in nums[0][1] else n
        else:
            pop = 150 if urgency in ("critical", "high") else 40

        ctx.risk_score = score
        ctx.urgency = urgency
        ctx.affected_population = pop

        recs = [
            f"Prioritize {urgency.upper()} response for {ctx.detected_hazard}",
            "Confirm affected coordinates before real dispatch",
            "Stage relief items and standby shelter capacity",
        ]
        if ctx.incident:
            db.add(RiskAssessment(
                incident_id=ctx.incident.id,
                risk_score=score,
                severity_level=urgency,
                affected_population_estimate=pop,
                infrastructure_risk="high" if score >= 70 else "moderate",
                accessibility_score=0.45 if ctx.detected_hazard in ("flood", "landslide") else 0.75,
                vulnerability_score=0.78 if score >= 75 else 0.55,
                recommendations_json=json.dumps(recs),
                is_simulated=ctx.is_simulated,
            ))

        return {
            "risk_score": score,
            "urgency": urgency,
            "affected_population_estimate": pop,
            "recommendations": recs,
            "_reasoning": f"Computed risk_score={score} ({urgency}) and estimated {pop} affected people.",
        }


class EarlyWarningAgent(BaseAgent):
    agent_key = "early_warning"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        if ctx.detected_hazard == "earthquake":
            eq = fetch_earthquake_feed()
            return {
                "alert_issued": False,
                "note": eq["note"],
                "feed_source": eq["source"],
                "_reasoning": "Earthquake post-event awareness checked; strictly avoided claiming earthquake prediction.",
            }

        alert_created = None
        if ctx.urgency in ("high", "critical"):
            code = f"ALT-AI-{ctx.run_id[-6:].upper()}"
            existing = db.query(Alert).filter(Alert.alert_code == code).first()
            if not existing:
                a = Alert(
                    alert_code=code,
                    title=f"AI Estimate: {ctx.detected_hazard.replace('_', ' ').title()} Risk at {ctx.location_name}",
                    message=f"AI ESTIMATE ({'SIMULATED' if ctx.is_simulated else 'REPORT-DRIVEN'}): {ctx.urgency.upper()} urgency {ctx.detected_hazard} reported near {ctx.location_name}. Follow official instructions.",
                    message_te=f"AI అంచనా: {ctx.location_name} వద్ద {ctx.detected_hazard} ప్రమాదం ({ctx.urgency}). అధికారిక సూచనలు పాటించండి.",
                    message_hi=f"AI अनुमान: {ctx.location_name} के पास {ctx.detected_hazard} का खतरा ({ctx.urgency})। आधिकारिक निर्देशों का पालन करें।",
                    hazard_type=ctx.detected_hazard,
                    severity=ctx.urgency,
                    source_type="ai_estimate",
                    source_name="ResQNet Early Warning Agent",
                    area_name=ctx.location_name,
                    latitude=ctx.latitude,
                    longitude=ctx.longitude,
                    radius_km=10.0,
                    is_active=True,
                )
                db.add(a)
                db.flush()
                alert_created = code

        return {
            "alert_code": alert_created,
            "source_type": "ai_estimate",
            "_reasoning": f"Evaluated early warning threshold for urgency={ctx.urgency}; alert_code={alert_created}.",
        }


class EmergencyCommunicationAgent(BaseAgent):
    agent_key = "emergency_communication"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        category_map = {
            "flood": "water_rescue",
            "water_emergency": "water_rescue",
            "fire": "fire",
            "industrial_accident": "fire",
            "cyclone": "disaster_management",
            "earthquake": "disaster_management",
            "landslide": "disaster_management",
        }
        target_cat = category_map.get(ctx.detected_hazard, "disaster_management")
        contact = db.query(EmergencyContact).filter(EmergencyContact.category == target_cat).first()
        org_name = contact.organization_name if contact else "District Emergency Control Room (Demo)"

        payload = {
            "report_code": ctx.incident.report_code if ctx.incident else ctx.run_id,
            "hazard_type": ctx.detected_hazard,
            "location": ctx.location_name,
            "coordinates": [ctx.latitude, ctx.longitude],
            "urgency": ctx.urgency,
            "requested_assistance": ctx.assistance_requested or "Rescue & relief",
            "verification_state": ctx.incident.verification_state if ctx.incident else "unverified",
            "dispatch_mode": "SIMULATED_ONLY_REQUIRES_ADMIN_APPROVAL",
        }
        draft = {
            "target_category": target_cat,
            "target_organization": org_name,
            "status": "Awaiting Authorisation",
            "payload": payload,
        }
        ctx.dispatch_drafts.append(draft)

        if ctx.incident:
            db.add(CommunicationApproval(
                incident_id=ctx.incident.id,
                target_category=target_cat,
                target_organization=org_name,
                channel="simulated_dispatch",
                payload_json=json.dumps(payload),
                status="Awaiting Authorisation",
                is_simulated=True,
            ))

        return {
            "draft_created": True,
            "status": "Awaiting Authorisation",
            "target_organization": org_name,
            "note": "Real emergency services are NOT called automatically; admin authorization required.",
            "_reasoning": f"Prepared simulated dispatch brief for {org_name} with status 'Awaiting Authorisation'.",
        }


class FireAndRescueAgent(BaseAgent):
    agent_key = "fire_and_rescue"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        actions = [
            "Prepare thermal imaging & structural shoring gear",
            "Isolate electrical mains and flammable storage perimeter",
            "Standby ladder tender and breathing apparatus team",
        ]
        ctx.recommended_actions.extend(actions)
        return {"specialist_checklist": actions, "_reasoning": "Generated fire & structural USAR checklist."}


class MedicalCoordinationAgent(BaseAgent):
    agent_key = "medical_coordination"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        actions = [
            "Stage trauma first-aid kits, ORS packs, and waterborne illness prophylaxis",
            "Alert nearest hospital triage desk (DEMO)",
            "Prepare Mobile Medical Van standby dispatch",
        ]
        ctx.recommended_actions.extend(actions)
        return {"medical_plan": actions, "_reasoning": "Prepared medical triage and ambulance staging plan."}


class PoliceCoordinationAgent(BaseAgent):
    agent_key = "police_coordination"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        actions = [
            "Establish safety perimeter and divert traffic away from flooded/blocked corridors",
            "Secure safe evacuation lane for emergency vehicles",
        ]
        ctx.recommended_actions.extend(actions)
        return {"traffic_perimeter_plan": actions, "_reasoning": "Prepared perimeter security and evacuation corridor plan."}


class DisasterResponseAgent(BaseAgent):
    agent_key = "disaster_response"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        actions = [
            f"Deploy {ctx.detected_hazard} field response SOP",
            "Prioritize elderly, children, and medically vulnerable evacuees",
            "Coordinate boat/vehicle extraction to nearest verified shelter",
        ]
        ctx.recommended_actions.extend(actions)
        return {"field_sop": actions, "_reasoning": f"Activated multi-agency field SOP for {ctx.detected_hazard}."}


class InventoryLogisticsAgent(BaseAgent):
    agent_key = "inventory_logistics"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        items = db.query(InventoryItem).all()
        shortages = []
        recommendations = []
        needed_cats = {"food", "water", "medicines", "first_aid"}
        if ctx.detected_hazard in ("flood", "cyclone"):
            needed_cats.update({"blankets", "emergency_supplies"})

        shortage_override = (ctx.scenario_overrides.get("warehouse_shortage_item") or "").lower()

        for item in items:
            is_short = item.quantity_available <= item.reorder_threshold or (
                shortage_override and shortage_override in item.item_name.lower()
            )
            if is_short:
                item.is_shortage = True
                shortages.append({
                    "item_id": item.id,
                    "item_name": item.item_name,
                    "warehouse_id": item.warehouse_id,
                    "available": item.quantity_available,
                    "threshold": item.reorder_threshold,
                })
            if item.category in needed_cats and item.quantity_available > 0:
                req_qty = max(10, min(item.quantity_available // 4, max(15, ctx.affected_population // 3)))
                recommendations.append({
                    "item_id": item.id,
                    "warehouse_id": item.warehouse_id,
                    "item_name": item.item_name,
                    "category": item.category,
                    "recommended_qty": req_qty,
                    "available": item.quantity_available,
                    "priority_score": round(ctx.risk_score, 1),
                })

        ctx.shortage_alerts = shortages
        ctx.recommended_supplies = recommendations[:4]

        # Auto-create a pending Requested relief order for top water/food item if incident exists and none exists yet
        created_order_code = None
        if ctx.incident and ctx.recommended_supplies:
            existing_order = db.query(ReliefOrder).filter(ReliefOrder.incident_id == ctx.incident.id).first()
            if not existing_order:
                top = ctx.recommended_supplies[0]
                code = f"RO-{uuid.uuid4().hex[:6].upper()}"
                order = ReliefOrder(
                    order_code=code,
                    incident_id=ctx.incident.id,
                    warehouse_id=top["warehouse_id"],
                    item_id=top["item_id"],
                    item_name=top["item_name"],
                    quantity_requested=top["recommended_qty"],
                    quantity_approved=0,
                    priority_score=ctx.risk_score,
                    priority_reason=f"Urgency={ctx.urgency}, pop={ctx.affected_population}, hazard={ctx.detected_hazard}",
                    status="Requested",
                    is_simulated=ctx.is_simulated,
                )
                db.add(order)
                db.flush()
                created_order_code = code

        return {
            "shortages_detected": len(shortages),
            "shortages": shortages,
            "recommended_supplies": ctx.recommended_supplies,
            "draft_relief_order": created_order_code,
            "_reasoning": f"Scanned {len(items)} warehouse stock items; found {len(shortages)} shortages and drafted relief recommendations.",
        }


class VehicleTrackingAgent(BaseAgent):
    agent_key = "vehicle_tracking"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        preferred_type = "Rescue Boat" if ctx.detected_hazard in ("flood", "water_emergency") else "Relief Truck"
        vehicles = db.query(Vehicle).filter(Vehicle.status == "Available").all()
        if not vehicles:
            vehicles = db.query(Vehicle).all()
        chosen = None
        best_dist = 1e9
        for v in vehicles:
            dist = haversine_km(v.current_lat, v.current_lng, ctx.latitude, ctx.longitude)
            bonus = -15.0 if v.vehicle_type == preferred_type else 0.0
            if dist + bonus < best_dist:
                best_dist = dist + bonus
                chosen = v

        if chosen:
            ctx.recommended_vehicle = {
                "id": chosen.id,
                "vehicle_code": chosen.vehicle_code,
                "name": chosen.name,
                "vehicle_type": chosen.vehicle_type,
                "status": chosen.status,
                "is_simulated": chosen.is_simulated,
                "approx_distance_km": round(haversine_km(chosen.current_lat, chosen.current_lng, ctx.latitude, ctx.longitude), 2),
            }
        return {
            "recommended_vehicle": ctx.recommended_vehicle,
            "note": "Simulated fleet coordinates only; no live GPS claimed.",
            "_reasoning": f"Matched simulated vehicle {chosen.vehicle_code if chosen else 'None'} for {ctx.detected_hazard}.",
        }


class RoutePlanningAgent(BaseAgent):
    agent_key = "route_planning"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        wh = db.query(Warehouse).first()
        orig_lat = wh.latitude if wh else 16.5193
        orig_lng = wh.longitude if wh else 80.6305
        orig_name = wh.name if wh else "Central Depot (Simulated)"

        blocked = ctx.scenario_overrides.get("blocked_roads") or ["Old Canal Underpass (Simulated Waterlogging)"]
        mid_lat = round((orig_lat + ctx.latitude) / 2 + 0.004, 5)
        mid_lng = round((orig_lng + ctx.longitude) / 2 - 0.003, 5)
        waypoints = [[orig_lat, orig_lng], [mid_lat, mid_lng], [ctx.latitude, ctx.longitude]]
        closures = [{"road": r, "reason": "Blocked / Flooded (Simulated)", "lat": mid_lat - 0.002, "lng": mid_lng + 0.002} for r in blocked]

        route_info = {
            "origin_name": orig_name,
            "dest_name": ctx.location_name,
            "waypoints": waypoints,
            "road_closures": closures,
            "notes": f"Bypassing {len(closures)} simulated road closure(s) via elevated corridor.",
        }
        ctx.recommended_route = route_info

        if ctx.incident:
            existing_route = db.query(Route).filter(Route.incident_id == ctx.incident.id).first()
            if not existing_route:
                db.add(Route(
                    route_code=f"RTE-{uuid.uuid4().hex[:6].upper()}",
                    incident_id=ctx.incident.id,
                    vehicle_id=ctx.recommended_vehicle["id"] if ctx.recommended_vehicle else None,
                    origin_name=orig_name,
                    origin_lat=orig_lat,
                    origin_lng=orig_lng,
                    dest_name=ctx.location_name,
                    dest_lat=ctx.latitude,
                    dest_lng=ctx.longitude,
                    waypoints_json=json.dumps(waypoints),
                    road_closures_json=json.dumps(closures),
                    status="Recommended",
                    notes=route_info["notes"],
                    is_simulated=True,
                ))

        return {
            "route": route_info,
            "_reasoning": f"Planned simulated corridor from {orig_name} avoiding {len(closures)} blocked road(s).",
        }


class ShelterManagementAgent(BaseAgent):
    agent_key = "shelter_management"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        shelters = db.query(Shelter).filter(Shelter.status == "Open").all()
        best = None
        best_dist = 1e9
        for s in shelters:
            if s.occupancy >= s.capacity:
                continue
            d = haversine_km(s.latitude, s.longitude, ctx.latitude, ctx.longitude)
            if d < best_dist:
                best_dist = d
                best = s
        if best:
            ctx.recommended_shelter = {
                "id": best.id,
                "name": best.name,
                "available_beds": best.capacity - best.occupancy,
                "distance_km": round(best_dist, 2),
                "is_simulated": best.is_simulated,
            }
        return {
            "nearest_open_shelter": ctx.recommended_shelter,
            "_reasoning": f"Identified nearest open shelter with spare capacity: {best.name if best else 'None'}.",
        }


class VolunteerCoordinationAgent(BaseAgent):
    agent_key = "volunteer_coordination"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        vols = db.query(Volunteer).filter(Volunteer.availability == "Available").all()
        matched = [
            {
                "id": v.id,
                "full_name": v.full_name,
                "skills": json.loads(v.skills_json or "[]"),
                "district": v.district,
            }
            for v in vols[:3]
        ]
        ctx.matched_volunteers = matched
        return {
            "available_volunteers_matched": len(matched),
            "volunteers": matched,
            "_reasoning": f"Matched {len(matched)} available volunteers (personal phone details protected).",
        }


class PublicInformationAgent(BaseAgent):
    agent_key = "public_information"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        shelter_name = ctx.recommended_shelter["name"] if ctx.recommended_shelter else "nearest municipal relief camp"
        ctx.public_bulletin = {
            "en": f"[{ctx.detected_hazard.upper()} ADVISORY - {'SIMULATED' if ctx.is_simulated else 'REPORTED'}] Incident near {ctx.location_name}. Move to higher/safe ground; nearest open shelter: {shelter_name}. Helpline: 112.",
            "te": f"[{ctx.detected_hazard.upper()} సూచన] {ctx.location_name} సమీపంలో అత్యవసర పరిస్థితి. సురక్షిత ప్రదేశానికి వెళ్లండి; సమీప శిబిరం: {shelter_name}. హెల్ప్‌లైన్: 112.",
            "hi": f"[{ctx.detected_hazard.upper()} सूचना] {ctx.location_name} के पास आपात स्थिति। सुरक्षित स्थान पर जाएं; नजदीकी आश्रय: {shelter_name}। हेल्पलाइन: 112।",
        }
        return {"bulletins": ctx.public_bulletin, "_reasoning": "Generated multilingual public safety bulletin (EN/TE/HI)."}


class SituationReportAgent(BaseAgent):
    agent_key = "situation_report"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        code = ctx.incident.report_code if ctx.incident else ctx.run_id
        sitrep = (
            f"SITREP [{code}] | Hazard: {ctx.detected_hazard.upper()} ({ctx.urgency.upper()}, risk={ctx.risk_score}) | "
            f"Location: {ctx.location_name} ({ctx.latitude:.4f}, {ctx.longitude:.4f}) | "
            f"Est. Affected: {ctx.affected_population} | "
            f"Vehicle: {ctx.recommended_vehicle['vehicle_code'] if ctx.recommended_vehicle else 'Pending'} | "
            f"Shelter: {ctx.recommended_shelter['name'] if ctx.recommended_shelter else 'Pending'} | "
            f"Shortages: {len(ctx.shortage_alerts)} | Dispatch Status: Awaiting Admin Authorisation."
        )
        ctx.situation_report = sitrep
        return {"situation_report": sitrep, "_reasoning": "Compiled executive Situation Report from shared agent context."}


class IncidentTimelineAgent(BaseAgent):
    agent_key = "incident_timeline"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        if ctx.incident:
            db.add(IncidentTimeline(
                incident_id=ctx.incident.id,
                event_type="ai_orchestration_completed",
                actor="AI Emergency Command Coordinator",
                title=f"Multi-agent assessment: {ctx.detected_hazard.upper()} ({ctx.urgency.upper()})",
                description=ctx.situation_report or "Agents completed classification, risk scoring, logistics check, and route planning.",
                metadata_json=json.dumps({
                    "run_id": ctx.run_id,
                    "risk_score": ctx.risk_score,
                    "agents_executed": len(ctx.agent_outputs) + 1,
                }),
            ))
        return {"timeline_recorded": bool(ctx.incident), "_reasoning": "Appended orchestration milestone to incident timeline."}


class PersonalSafetyAssistantAgent(BaseAgent):
    agent_key = "personal_safety_assistant"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        guidance = {
            "flood": "Turn off main electricity if water enters, move to upper floors, never walk through fast-moving floodwater, boil drinking water.",
            "cyclone": "Stay indoors away from windows, keep battery torch & emergency kit ready, unplug non-essential appliances.",
            "fire": "Stay low below smoke, use stairs not elevators, evacuate immediately and call 101 / 112.",
            "earthquake": "Drop, Cover, and Hold On under sturdy furniture. Note: Earthquakes cannot be predicted beforehand.",
        }
        advice = guidance.get(ctx.detected_hazard, "Follow verified local authorities, keep emergency kit and phone charged, dial 112 in life-threatening emergencies.")
        return {
            "guidance_type": "AI-assisted preparedness guidance (verify with official authorities)",
            "safety_steps": advice,
            "_reasoning": f"Provided safety instructions tailored to {ctx.detected_hazard}.",
        }


class RecoveryAnalyticsAgent(BaseAgent):
    agent_key = "recovery_analytics"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        total_incidents = db.query(Incident).count()
        total_orders = db.query(ReliefOrder).count()
        delivered = db.query(ReliefOrder).filter(ReliefOrder.status == "Delivered").count()
        return {
            "total_incidents": total_incidents,
            "total_relief_orders": total_orders,
            "delivered_orders": delivered,
            "fulfillment_rate_pct": round((delivered / total_orders) * 100, 1) if total_orders else 0.0,
            "_reasoning": "Computed recovery and relief fulfillment readiness metrics.",
        }
