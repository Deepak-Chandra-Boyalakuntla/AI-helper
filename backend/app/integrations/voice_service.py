import re
from typing import Any, Dict, Optional
import httpx
from sqlalchemy.orm import Session

from app.agents.specialists import HAZARD_KEYWORDS
from app.core.config import get_settings
from app.models.community import VoiceTranscript
from app.services.translation import detect_language, translate_to_english

KNOWN_LOCATIONS = [
    "Vijayawada", "Krishnalanka", "Kakinada", "Visakhapatnam", "Hyderabad", "Guntur", "Bhavanipuram", "Auto Nagar"
]


def extract_hazard_and_location(text: str) -> Dict[str, Optional[str]]:
    lower = text.lower()
    detected_hazard = None
    for h_type, kws in HAZARD_KEYWORDS.items():
        if any(kw in lower for kw in kws):
            detected_hazard = h_type
            break
    detected_loc = None
    for loc in KNOWN_LOCATIONS:
        if loc.lower() in lower:
            detected_loc = loc
            break
    if not detected_loc:
        m = re.search(r"\b(?:near|at|in)\s+([A-Z][a-zA-Z0-9\s]{2,28})", text)
        if m:
            detected_loc = m.group(1).strip()
    return {"hazard": detected_hazard, "location": detected_loc}


def process_voice_report(
    db: Session,
    user_id: Optional[int],
    language: str = "auto",
    transcript_text: Optional[str] = None,
    audio_bytes: Optional[bytes] = None,
    filename: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Transcribe voice audio via configured STT provider (OpenAI Whisper) or accept
    browser Web Speech API transcript. NEVER invents a transcript if transcription fails.
    """
    settings = get_settings()
    provider_used = "browser_web_speech"
    raw_transcript = (transcript_text or "").strip()

    # If audio bytes were uploaded and no transcript came from browser Web Speech API, try Whisper if configured
    if audio_bytes and not raw_transcript:
        if settings.OPENAI_API_KEY.strip():
            try:
                files = {"file": (filename or "recording.webm", audio_bytes, "audio/webm")}
                data: Dict[str, Any] = {"model": "whisper-1"}
                if language in ("en", "te", "hi"):
                    data["language"] = language
                with httpx.Client(timeout=20.0) as client:
                    resp = client.post(
                        "https://api.openai.com/v1/audio/transcriptions",
                        headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                        data=data,
                        files=files,
                    )
                    resp.raise_for_status()
                    raw_transcript = (resp.json().get("text") or "").strip()
                    provider_used = "openai_whisper"
            except Exception as exc:
                rec = VoiceTranscript(
                    user_id=user_id,
                    language=language,
                    detected_language=language if language != "auto" else "en",
                    original_transcript="",
                    translated_transcript="",
                    provider="openai_whisper",
                    status="failed",
                    error_message=f"STT transcription failed: {type(exc).__name__}",
                )
                db.add(rec)
                db.commit()
                db.refresh(rec)
                return {
                    "id": rec.id,
                    "status": "failed",
                    "provider": "openai_whisper",
                    "error_message": "Speech-to-text provider failed to transcribe audio. Please edit or type your emergency report manually.",
                    "original_transcript": "",
                    "translated_transcript": "",
                    "detected_language": rec.detected_language,
                    "extracted_hazard": None,
                    "extracted_location": None,
                }
        else:
            rec = VoiceTranscript(
                user_id=user_id,
                language=language,
                detected_language=language if language != "auto" else "en",
                original_transcript="",
                translated_transcript="",
                provider="none_configured",
                status="unavailable",
                error_message="No server STT API key configured and no browser Web Speech transcript captured.",
            )
            db.add(rec)
            db.commit()
            db.refresh(rec)
            return {
                "id": rec.id,
                "status": "unavailable",
                "provider": "none_configured",
                "error_message": "Audio recorded, but server STT (OPENAI_API_KEY) is not configured and browser speech recognition returned no text. Please type or edit the report manually.",
                "original_transcript": "",
                "translated_transcript": "",
                "detected_language": rec.detected_language,
                "extracted_hazard": None,
                "extracted_location": None,
            }

    if not raw_transcript:
        rec = VoiceTranscript(
            user_id=user_id,
            language=language,
            detected_language="en",
            original_transcript="",
            translated_transcript="",
            provider=provider_used,
            status="failed",
            error_message="Empty transcript submitted; no speech detected.",
        )
        db.add(rec)
        db.commit()
        db.refresh(rec)
        return {
            "id": rec.id,
            "status": "failed",
            "provider": provider_used,
            "error_message": "No speech transcript was detected. Please try speaking again or type your emergency report.",
            "original_transcript": "",
            "translated_transcript": "",
            "detected_language": "en",
            "extracted_hazard": None,
            "extracted_location": None,
        }

    detected = detect_language(raw_transcript) if language in ("auto", "", None) else language
    translated, detected = translate_to_english(raw_transcript, detected)
    extracted = extract_hazard_and_location(f"{translated} {raw_transcript}")

    rec = VoiceTranscript(
        user_id=user_id,
        language=language,
        detected_language=detected,
        original_transcript=raw_transcript,
        translated_transcript=translated,
        extracted_hazard=extracted["hazard"],
        extracted_location=extracted["location"],
        provider=provider_used,
        status="transcribed",
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)

    return {
        "id": rec.id,
        "status": "transcribed",
        "provider": provider_used,
        "original_transcript": rec.original_transcript,
        "translated_transcript": rec.translated_transcript,
        "detected_language": rec.detected_language,
        "extracted_hazard": rec.extracted_hazard,
        "extracted_location": rec.extracted_location,
        "error_message": None,
    }
