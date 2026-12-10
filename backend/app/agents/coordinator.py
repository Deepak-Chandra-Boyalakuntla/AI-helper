import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.agents.base import BaseAgent, IncidentContext
from app.agents.specialists import (
    DisasterResponseAgent,
    EarlyWarningAgent,
    EmergencyCommunicationAgent,
    FireAndRescueAgent,
    HazardDetectionAgent,
    IncidentTimelineAgent,
    InventoryLogisticsAgent,
    LocationVerificationAgent,
    MedicalCoordinationAgent,
    MisinformationDetectionAgent,
    PersonalSafetyAssistantAgent,
    PoliceCoordinationAgent,
    PublicInformationAgent,
    RecoveryAnalyticsAgent,
    RiskAssessmentAgent,
    RoutePlanningAgent,
    ShelterManagementAgent,
    SituationReportAgent,
    VehicleTrackingAgent,
    VolunteerCoordinationAgent,
    WeatherMonitoringAgent,
)
from app.models.agent import AIAgent, AgentExecutionLog
from app.models.incident import Incident


AGENT_REGISTRY: Dict[str, BaseAgent] = {
    "weather_monitoring": WeatherMonitoringAgent(),
    "hazard_detection": HazardDetectionAgent(),
    "misinformation_detection": MisinformationDetectionAgent(),
    "location_verification": LocationVerificationAgent(),
    "risk_assessment": RiskAssessmentAgent(),
    "early_warning": EarlyWarningAgent(),
    "emergency_communication": EmergencyCommunicationAgent(),
    "fire_and_rescue": FireAndRescueAgent(),
    "medical_coordination": MedicalCoordinationAgent(),
    "police_coordination": PoliceCoordinationAgent(),
    "disaster_response": DisasterResponseAgent(),
    "inventory_logistics": InventoryLogisticsAgent(),
    "vehicle_tracking": VehicleTrackingAgent(),
    "route_planning": RoutePlanningAgent(),
    "shelter_management": ShelterManagementAgent(),
    "volunteer_coordination": VolunteerCoordinationAgent(),
    "public_information": PublicInformationAgent(),
    "situation_report": SituationReportAgent(),
    "incident_timeline": IncidentTimelineAgent(),
    "personal_safety_assistant": PersonalSafetyAssistantAgent(),
    "recovery_analytics": RecoveryAnalyticsAgent(),
}


class EmergencyCommandCoordinator:
    """Central Agent: AI Emergency Command Coordinator."""

    agent_key = "command_coordinator"

    def orchestrate(
        self,
        db: Session,
        incident: Optional[Incident] = None,
        agent_keys: Optional[List[str]] = None,
        scenario_overrides: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        started = time.perf_counter()
        run_id = f"RUN-{uuid.uuid4().hex[:10].upper()}"

        if incident:
            loc = incident.location
            ctx = IncidentContext(
                run_id=run_id,
                incident=incident,
                text=incident.translated_text or incident.original_text,
                original_text=incident.original_text,
                language=incident.original_language,
                latitude=loc.latitude if loc else 16.5062,
                longitude=loc.longitude if loc else 80.6480,
                location_name=loc.name if loc else "Reported Area",
                reporter_lat=incident.reporter_lat,
                reporter_lng=incident.reporter_lng,
                is_simulated=incident.is_simulated,
                detected_hazard=incident.hazard_type or "unknown",
                urgency=incident.urgency or "medium",
                assistance_requested=incident.assistance_requested or "",
                scenario_overrides=scenario_overrides or {},
            )
        else:
            ov = scenario_overrides or {}
            ctx = IncidentContext(
                run_id=run_id,
                incident=None,
                text=ov.get("text", "Simulated multi-hazard readiness check"),
                original_text=ov.get("text", "Simulated multi-hazard readiness check"),
                language=ov.get("language", "en"),
                latitude=float(ov.get("latitude", 16.5062)),
                longitude=float(ov.get("longitude", 80.6480)),
                location_name=ov.get("location_name", "Vijayawada Basin (Simulated)"),
                is_simulated=True,
                detected_hazard=ov.get("hazard_type", "flood"),
                scenario_overrides=ov,
            )

        coord_row = db.query(AIAgent).filter(AIAgent.agent_key == self.agent_key).first()
        if coord_row:
            coord_row.status = "active"
            db.flush()

        # Step 1-4: Core classification, weather, location verification, risk & misinformation
        if agent_keys:
            plan = [k for k in agent_keys if k in AGENT_REGISTRY]
        else:
            core_pipeline = [
                "weather_monitoring",
                "hazard_detection",
                "location_verification",
                "misinformation_detection",
                "risk_assessment",
            ]
            for k in core_pipeline:
                AGENT_REGISTRY[k].run(db, ctx)

            # Step 5: Select relevant specialist response agents dynamically
            specialist_keys = ["disaster_response", "early_warning", "emergency_communication"]
            if ctx.detected_hazard in ("fire", "industrial_accident", "earthquake"):
                specialist_keys.append("fire_and_rescue")
            if ctx.detected_hazard in ("flood", "cyclone", "fire", "earthquake", "tsunami") or "medic" in ctx.text.lower():
                specialist_keys.append("medical_coordination")
            if ctx.urgency in ("high", "critical") or ctx.detected_hazard in ("flood", "fire", "cyclone"):
                specialist_keys.append("police_coordination")

            logistics_pipeline = [
                "inventory_logistics",
                "vehicle_tracking",
                "route_planning",
                "shelter_management",
                "volunteer_coordination",
                "public_information",
                "personal_safety_assistant",
                "situation_report",
                "incident_timeline",
                "recovery_analytics",
            ]
            plan = specialist_keys + logistics_pipeline
            ctx.selected_agents = core_pipeline + plan

        if agent_keys:
            ctx.selected_agents = plan

        for k in plan:
            AGENT_REGISTRY[k].run(db, ctx)

        # Step 9: Update the Incident record in DB with shared findings
        if incident:
            if ctx.detected_hazard and ctx.detected_hazard != "unknown":
                incident.hazard_type = ctx.detected_hazard
            if ctx.urgency:
                incident.urgency = ctx.urgency
            if ctx.affected_population:
                incident.affected_population_estimate = ctx.affected_population
            if ctx.hazard_confidence:
                incident.confidence_score = ctx.hazard_confidence
            if ctx.assistance_requested and not incident.assistance_requested:
                incident.assistance_requested = ctx.assistance_requested
            incident.missing_info_json = json.dumps(ctx.missing_info)
            db.flush()

        duration_ms = max(1, int((time.perf_counter() - started) * 1000))
        summary_out = {
            "run_id": run_id,
            "hazard": ctx.detected_hazard,
            "urgency": ctx.urgency,
            "risk_score": ctx.risk_score,
            "affected_population": ctx.affected_population,
            "selected_agents": ctx.selected_agents,
            "shortages_count": len(ctx.shortage_alerts),
            "recommended_vehicle": ctx.recommended_vehicle,
            "recommended_shelter": ctx.recommended_shelter,
            "situation_report": ctx.situation_report,
        }

        if coord_row:
            coord_row.status = "idle"
            coord_row.last_run_at = datetime.now(timezone.utc)
            coord_row.total_runs = (coord_row.total_runs or 0) + 1
            db.add(
                AgentExecutionLog(
                    run_id=run_id,
                    incident_id=incident.id if incident else None,
                    agent_id=coord_row.id,
                    status="completed",
                    input_summary_json=json.dumps({
                        "incident_id": incident.id if incident else None,
                        "location": ctx.location_name,
                    }),
                    output_summary_json=json.dumps(summary_out),
                    reasoning=f"Coordinated {len(ctx.selected_agents)} specialist agents for {ctx.detected_hazard} ({ctx.urgency}).",
                    duration_ms=duration_ms,
                    mode="rule_based",
                )
            )
        db.commit()

        return {
            "run_id": run_id,
            "incident_id": incident.id if incident else None,
            "summary": summary_out,
            "agent_outputs": ctx.agent_outputs,
        }


coordinator = EmergencyCommandCoordinator()
