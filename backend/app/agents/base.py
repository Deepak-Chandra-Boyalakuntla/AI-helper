import json
import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.agent import AIAgent, AgentExecutionLog
from app.models.incident import Incident


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@dataclass
class IncidentContext:
    run_id: str
    incident: Optional[Incident] = None
    text: str = ""
    original_text: str = ""
    language: str = "en"
    latitude: float = 16.5062
    longitude: float = 80.6480
    location_name: str = "Unknown Location"
    reporter_lat: Optional[float] = None
    reporter_lng: Optional[float] = None
    is_simulated: bool = True
    scenario_overrides: Dict[str, Any] = field(default_factory=dict)

    # Shared findings populated across agents
    detected_hazard: str = "unknown"
    hazard_confidence: float = 0.0
    hazard_indicators: List[str] = field(default_factory=list)
    urgency: str = "medium"
    risk_score: float = 50.0
    affected_population: int = 25
    assistance_requested: str = ""
    missing_info: List[str] = field(default_factory=list)
    weather_data: Dict[str, Any] = field(default_factory=dict)
    duplicate_incident_id: Optional[int] = None
    misinformation_flags: List[str] = field(default_factory=list)
    selected_agents: List[str] = field(default_factory=list)
    recommended_actions: List[str] = field(default_factory=list)
    shortage_alerts: List[Dict[str, Any]] = field(default_factory=list)
    recommended_supplies: List[Dict[str, Any]] = field(default_factory=list)
    recommended_vehicle: Optional[Dict[str, Any]] = None
    recommended_route: Optional[Dict[str, Any]] = None
    recommended_shelter: Optional[Dict[str, Any]] = None
    matched_volunteers: List[Dict[str, Any]] = field(default_factory=list)
    dispatch_drafts: List[Dict[str, Any]] = field(default_factory=list)
    public_bulletin: Dict[str, str] = field(default_factory=dict)
    situation_report: str = ""
    agent_outputs: Dict[str, Dict[str, Any]] = field(default_factory=dict)


class BaseAgent:
    agent_key: str = "base"

    def process(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        raise NotImplementedError

    def run(self, db: Session, ctx: IncidentContext) -> Dict[str, Any]:
        started = time.perf_counter()
        agent_row = db.query(AIAgent).filter(AIAgent.agent_key == self.agent_key).first()
        input_summary = {
            "incident_id": ctx.incident.id if ctx.incident else None,
            "hazard_hint": ctx.detected_hazard,
            "location": ctx.location_name,
            "lat": ctx.latitude,
            "lng": ctx.longitude,
        }
        status = "completed"
        error_msg = None
        output: Dict[str, Any] = {}
        mode = "rule_based"
        reasoning = ""

        try:
            if agent_row:
                agent_row.status = "active"
                db.flush()
            result = self.process(db, ctx)
            mode = result.pop("_mode", "rule_based")
            reasoning = result.pop("_reasoning", "Processed using deterministic domain rules.")
            output = result
            ctx.agent_outputs[self.agent_key] = output
        except Exception as exc:
            status = "error"
            error_msg = str(exc)
            reasoning = f"Agent encountered an error: {error_msg}"
            output = {"error": error_msg}

        duration_ms = max(1, int((time.perf_counter() - started) * 1000))
        if agent_row:
            agent_row.status = "error" if status == "error" else "idle"
            agent_row.last_run_at = datetime.now(timezone.utc)
            agent_row.total_runs = (agent_row.total_runs or 0) + 1
            db.add(
                AgentExecutionLog(
                    run_id=ctx.run_id,
                    incident_id=ctx.incident.id if ctx.incident else None,
                    agent_id=agent_row.id,
                    status=status,
                    input_summary_json=json.dumps(input_summary),
                    output_summary_json=json.dumps(output),
                    reasoning=reasoning,
                    duration_ms=duration_ms,
                    mode=mode,
                    error_message=error_msg,
                )
            )
            db.flush()
        return output
