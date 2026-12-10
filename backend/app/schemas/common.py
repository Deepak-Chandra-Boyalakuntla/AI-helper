from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


# ---------- AUTH ----------
class UserRegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=6, max_length=128)
    phone: Optional[str] = None
    role_name: str = Field(default="citizen")
    preferred_language: str = Field(default="en")


class UserLoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    phone: Optional[str] = None
    role: str
    preferred_language: str
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- LOCATIONS & INCIDENTS ----------
class LocationIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    address: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    country: str = "India"
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    is_simulated: bool = True
    confirmed_by_user: bool = False


class LocationOut(LocationIn):
    id: int
    created_at: datetime


class IncidentCreate(BaseModel):
    title: Optional[str] = None
    description: str = Field(..., min_length=3)
    original_language: str = "auto"
    hazard_type: Optional[str] = None
    urgency: Optional[str] = None
    source_channel: str = "web"
    is_simulated: bool = True
    is_sos: bool = False
    reporter_name: Optional[str] = None
    reporter_phone: Optional[str] = None
    reporter_lat: Optional[float] = None
    reporter_lng: Optional[float] = None
    affected_population_estimate: Optional[int] = None
    assistance_requested: Optional[str] = None
    client_report_id: Optional[str] = Field(default=None, max_length=64)
    recorded_offline_at: Optional[str] = Field(default=None, max_length=64)
    location: LocationIn
    run_agents: bool = True


class IncidentUpdate(BaseModel):
    title: Optional[str] = None
    hazard_type: Optional[str] = None
    urgency: Optional[str] = None
    status: Optional[str] = None
    verification_state: Optional[str] = None
    assistance_requested: Optional[str] = None
    affected_population_estimate: Optional[int] = None
    confirmed_by_user: Optional[bool] = None


class IncidentAssign(BaseModel):
    responder_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    notes: Optional[str] = None


# ---------- AI AGENTS ----------
class AgentRunRequest(BaseModel):
    incident_id: Optional[int] = None
    agent_keys: Optional[List[str]] = None
    scenario_context: Optional[Dict[str, Any]] = None


# ---------- ALERTS ----------
class AlertCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    message: str = Field(..., min_length=3)
    message_te: Optional[str] = None
    message_hi: Optional[str] = None
    hazard_type: str
    severity: str = "warning"
    source_type: str = "simulated"
    source_name: str = "ResQNet Command Centre"
    area_name: str
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    radius_km: float = Field(default=15.0, ge=0.5, le=500.0)


# ---------- INVENTORY & RELIEF ----------
class InventoryCreate(BaseModel):
    warehouse_id: int
    item_name: str = Field(..., min_length=2, max_length=150)
    category: str
    unit: str = "units"
    quantity_available: int = Field(..., ge=0)
    quantity_allocated: int = Field(default=0, ge=0)
    reorder_threshold: int = Field(default=50, ge=0)


class InventoryUpdate(BaseModel):
    quantity_available: Optional[int] = Field(default=None, ge=0)
    quantity_allocated: Optional[int] = Field(default=None, ge=0)
    reorder_threshold: Optional[int] = Field(default=None, ge=0)


class ReliefOrderCreate(BaseModel):
    incident_id: Optional[int] = None
    warehouse_id: int
    item_id: Optional[int] = None
    item_name: Optional[str] = None
    quantity_requested: int = Field(..., ge=1)
    is_simulated: bool = True


class ReliefOrderUpdate(BaseModel):
    status: Optional[str] = None
    quantity_approved: Optional[int] = Field(default=None, ge=0)
    vehicle_id: Optional[int] = None


# ---------- SHELTERS, VEHICLES, VOLUNTEERS ----------
class ShelterCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    address: str = ""
    district: str = ""
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    capacity: int = Field(..., ge=1)
    occupancy: int = Field(default=0, ge=0)
    facilities: List[str] = Field(default_factory=list)
    status: str = "Open"
    contact_phone: str = "Demo Shelter Desk"
    is_simulated: bool = True


class ShelterUpdate(BaseModel):
    occupancy: Optional[int] = Field(default=None, ge=0)
    status: Optional[str] = None
    facilities: Optional[List[str]] = None


class VehicleCreate(BaseModel):
    vehicle_code: str
    name: str
    vehicle_type: str
    status: str = "Available"
    current_lat: float = Field(..., ge=-90, le=90)
    current_lng: float = Field(..., ge=-180, le=180)
    is_simulated: bool = True


class VehicleUpdate(BaseModel):
    status: Optional[str] = None
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    destination_name: Optional[str] = None
    destination_lat: Optional[float] = None
    destination_lng: Optional[float] = None
    delivery_status: Optional[str] = None
    assigned_incident_id: Optional[int] = None


class VolunteerCreate(BaseModel):
    full_name: str
    phone: str
    skills: List[str] = Field(default_factory=list)
    district: str = ""
    availability: str = "Available"


class VolunteerUpdate(BaseModel):
    availability: Optional[str] = None
    assigned_incident_id: Optional[int] = None
    assigned_shelter_id: Optional[int] = None
    task_status: Optional[str] = None


# ---------- ASSISTANT, VOICE, WHATSAPP, SIMULATION ----------
class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    language: str = "en"
    hazard_focus: Optional[str] = None


class WhatsAppSimulatorInput(BaseModel):
    phone: str = "+91-90000-12345"
    message_type: str = "text"  # text | voice | location
    text: str = ""
    language: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    confirm_location: Optional[bool] = None


class SimulationRequest(BaseModel):
    hazard_type: str = "flood"
    area_name: str = "Vijayawada Krishnalanka Basin"
    latitude: float = 16.5015
    longitude: float = 80.6392
    affected_population: int = 250
    blocked_roads: List[str] = Field(default_factory=lambda: ["Old Canal Underpass"])
    warehouse_shortage_item: Optional[str] = None
    language: str = "en"
