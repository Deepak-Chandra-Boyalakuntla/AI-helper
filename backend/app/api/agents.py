import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.agents.coordinator import coordinator
from app.core.deps import get_current_user_optional
from app.core.ws import ws_manager
from app.database.session import get_db
from app.models.agent import AIAgent, AgentExecutionLog
from app.models.auth import User
from app.models.incident import Incident
from app.schemas.common import AgentRunRequest

router = APIRouter(prefix="/api/agents", tags=["AI Agents"])


@router.get("")
def list_agents(db: Session = Depends(get_db)):
    agents = db.query(AIAgent).order_by(AIAgent.id.asc()).all()
    return {
        "items": [
            {
                "id": a.id,
                "agent_key": a.agent_key,
                "name": a.name,
                "role_title": a.role_title,
                "category": a.category,
                "description": a.description,
                "status": a.status,
                "last_run_at": a.last_run_at,
                "total_runs": a.total_runs,
            }
            for a in agents
        ],
        "total": len(agents),
    }


@router.post("/run")
async def run_agents(
    payload: AgentRunRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    incident = None
    if payload.incident_id is not None:
        incident = (
            db.query(Incident)
            .options(joinedload(Incident.location))
            .filter(Incident.id == payload.incident_id)
            .first()
        )
        if not incident:
            raise HTTPException(status_code=404, detail="Incident not found")

    res = coordinator.orchestrate(
        db,
        incident=incident,
        agent_keys=payload.agent_keys,
        scenario_overrides=payload.scenario_context,
    )
    await ws_manager.broadcast("agents_executed", {"run_id": res["run_id"], "incident_id": res["incident_id"]})
    return res


@router.get("/activity")
def get_agent_activity(
    incident_id: Optional[int] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    q = db.query(AgentExecutionLog).options(joinedload(AgentExecutionLog.agent)).order_by(AgentExecutionLog.id.desc())
    if incident_id is not None:
        q = q.filter(AgentExecutionLog.incident_id == incident_id)
    logs = q.limit(limit).all()
    return {
        "items": [
            {
                "id": log.id,
                "run_id": log.run_id,
                "incident_id": log.incident_id,
                "agent_id": log.agent_id,
                "agent_key": log.agent.agent_key if log.agent else "",
                "agent_name": log.agent.name if log.agent else "",
                "status": log.status,
                "input_summary": json.loads(log.input_summary_json or "{}"),
                "output_summary": json.loads(log.output_summary_json or "{}"),
                "reasoning": log.reasoning,
                "duration_ms": log.duration_ms,
                "mode": log.mode,
                "error_message": log.error_message,
                "created_at": log.created_at,
            }
            for log in logs
        ],
        "total": len(logs),
    }
