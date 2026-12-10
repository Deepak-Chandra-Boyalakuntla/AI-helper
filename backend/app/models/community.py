from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Shelter(Base):
    __tablename__ = "shelters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(String(300), default="")
    district: Mapped[str] = mapped_column(String(120), default="")
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, default=100)
    occupancy: Mapped[int] = mapped_column(Integer, default=0)
    facilities_json: Mapped[str] = mapped_column(Text, default="[]")
    status: Mapped[str] = mapped_column(String(32), default="Open")
    contact_phone: Mapped[str] = mapped_column(String(64), default="Demo Shelter Desk")
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    last_updated: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Volunteer(Base):
    __tablename__ = "volunteers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone_masked: Mapped[str] = mapped_column(String(64), default="******0000")
    skills_json: Mapped[str] = mapped_column(Text, default="[]")
    availability: Mapped[str] = mapped_column(String(32), default="Available")
    assigned_incident_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    assigned_shelter_id: Mapped[Optional[int]] = mapped_column(ForeignKey("shelters.id", ondelete="SET NULL"), nullable=True)
    task_status: Mapped[str] = mapped_column(String(40), default="Standby")
    district: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_phone: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    direction: Mapped[str] = mapped_column(String(16), nullable=False)  # inbound | outbound
    message_type: Mapped[str] = mapped_column(String(32), default="text")
    language: Mapped[str] = mapped_column(String(16), default="en")
    raw_text: Mapped[str] = mapped_column(Text, default="")
    translated_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    media_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    shared_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    shared_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    menu_state: Mapped[str] = mapped_column(String(64), default="start")
    linked_incident_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class VoiceTranscript(Base):
    __tablename__ = "voice_transcripts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    language: Mapped[str] = mapped_column(String(16), default="auto")
    detected_language: Mapped[str] = mapped_column(String(16), default="en")
    original_transcript: Mapped[str] = mapped_column(Text, default="")
    translated_transcript: Mapped[str] = mapped_column(Text, default="")
    extracted_hazard: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    extracted_location: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    provider: Mapped[str] = mapped_column(String(64), default="browser_web_speech")
    status: Mapped[str] = mapped_column(String(32), default="transcribed")
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    linked_incident_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
