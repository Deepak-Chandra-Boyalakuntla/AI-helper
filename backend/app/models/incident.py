from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    district: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    state: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    country: Mapped[str] = mapped_column(String(80), default="India")
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    confirmed_by_user: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    incidents: Mapped[list["Incident"]] = relationship("Incident", back_populates="location")


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    report_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    client_report_id: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True, index=True)
    recorded_offline_at: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    original_text: Mapped[str] = mapped_column(Text, nullable=False)
    translated_text: Mapped[str] = mapped_column(Text, nullable=False)
    original_language: Mapped[str] = mapped_column(String(16), default="en")
    hazard_type: Mapped[str] = mapped_column(String(64), default="unknown", index=True)
    urgency: Mapped[str] = mapped_column(String(32), default="medium", index=True)
    status: Mapped[str] = mapped_column(String(40), default="reported", index=True)
    verification_state: Mapped[str] = mapped_column(String(40), default="unverified", index=True)
    source_channel: Mapped[str] = mapped_column(String(40), default="web")
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    is_sos: Mapped[bool] = mapped_column(Boolean, default=False)

    reporter_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    reporter_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    reporter_phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    reporter_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    reporter_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    affected_population_estimate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    assistance_requested: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    confidence_score: Mapped[float] = mapped_column(Float, default=0.0)
    missing_info_json: Mapped[str] = mapped_column(Text, default="[]")

    assigned_responder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    duplicate_of_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id"), nullable=True)
    location_id: Mapped[Optional[int]] = mapped_column(ForeignKey("locations.id"), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    location: Mapped[Optional["Location"]] = relationship("Location", back_populates="incidents")
    hazard_classifications: Mapped[list["HazardClassification"]] = relationship(
        "HazardClassification", back_populates="incident", cascade="all, delete-orphan"
    )
    risk_assessments: Mapped[list["RiskAssessment"]] = relationship(
        "RiskAssessment", back_populates="incident", cascade="all, delete-orphan"
    )
    timelines: Mapped[list["IncidentTimeline"]] = relationship(
        "IncidentTimeline", back_populates="incident", cascade="all, delete-orphan", order_by="IncidentTimeline.created_at"
    )


class HazardClassification(Base):
    __tablename__ = "hazard_classifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    incident_id: Mapped[int] = mapped_column(ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True)
    hazard_type: Mapped[str] = mapped_column(String(64), nullable=False)
    sub_type: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.75)
    classifier_source: Mapped[str] = mapped_column(String(64), default="rule_based")
    indicators_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    incident: Mapped["Incident"] = relationship("Incident", back_populates="hazard_classifications")


class RiskAssessment(Base):
    __tablename__ = "risk_assessments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    incident_id: Mapped[int] = mapped_column(ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True)
    risk_score: Mapped[float] = mapped_column(Float, default=50.0)
    severity_level: Mapped[str] = mapped_column(String(32), default="medium")
    affected_population_estimate: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    infrastructure_risk: Mapped[str] = mapped_column(String(64), default="moderate")
    accessibility_score: Mapped[float] = mapped_column(Float, default=0.7)
    vulnerability_score: Mapped[float] = mapped_column(Float, default=0.6)
    recommendations_json: Mapped[str] = mapped_column(Text, default="[]")
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    incident: Mapped["Incident"] = relationship("Incident", back_populates="risk_assessments")


class IncidentTimeline(Base):
    __tablename__ = "incident_timelines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    incident_id: Mapped[int] = mapped_column(ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    actor: Mapped[str] = mapped_column(String(120), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    metadata_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    incident: Mapped["Incident"] = relationship("Incident", back_populates="timelines")
