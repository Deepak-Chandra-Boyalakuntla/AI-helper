import json
import uuid
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.agents.coordinator import coordinator
from app.core.config import get_settings
from app.models.community import Shelter, WhatsAppMessage
from app.models.incident import Incident, IncidentTimeline, Location
from app.services.translation import detect_language, localize_status, translate_to_english

MENUS = {
    "en": (
        "Welcome to ResQNet AI.\n"
        "Select your language: English | Telugu | Hindi\n\n"
        "Menu:\n"
        "1. Report Emergency\n"
        "2. Safety Instructions\n"
        "3. Find Shelters\n"
        "4. Request Food or Water\n"
        "5. Request Medical Help\n"
        "6. Check Report Status"
    ),
    "te": (
        "ResQNet AI కు స్వాగతం.\n"
        "భాష ఎంచుకోండి: English | Telugu (తెలుగు) | Hindi\n\n"
        "మెనూ:\n"
        "1. అత్యవసర పరిస్థితిని నివేదించండి (Report Emergency)\n"
        "2. భద్రతా సూచనలు (Safety Instructions)\n"
        "3. ఆశ్రయ శిబిరాలను కనుగొనండి (Find Shelters)\n"
        "4. ఆహారం లేదా నీరు అభ్యర్థించండి (Food/Water)\n"
        "5. వైద్య సహాయం అభ్యర్థించండి (Medical Help)\n"
        "6. నివేదిక స్థితిని తనిఖీ చేయండి (Check Status)"
    ),
    "hi": (
        "ResQNet AI में आपका स्वागत है।\n"
        "अपनी भाषा चुनें: English | Telugu | Hindi (हिंदी)\n\n"
        "मेनू:\n"
        "1. आपातकाल की रिपोर्ट करें (Report Emergency)\n"
        "2. सुरक्षा निर्देश (Safety Instructions)\n"
        "3. आश्रय स्थल खोजें (Find Shelters)\n"
        "4. भोजन या पानी का अनुरोध करें (Food/Water)\n"
        "5. चिकित्सा सहायता मांगें (Medical Help)\n"
        "6. रिपोर्ट की स्थिति जांचें (Check Status)"
    ),
}


def _get_session_state(db: Session, phone: str) -> Dict[str, Any]:
    last_msg = (
        db.query(WhatsAppMessage)
        .filter(WhatsAppMessage.session_phone == phone)
        .order_by(WhatsAppMessage.id.desc())
        .first()
    )
    if not last_msg:
        return {"language": "en", "menu_state": "start", "incident_id": None}
    return {
        "language": last_msg.language or "en",
        "menu_state": last_msg.menu_state or "start",
        "incident_id": last_msg.linked_incident_id,
    }


def push_whatsapp_status_update(db: Session, incident: Incident, message_en: str) -> None:
    """If an incident originated on WhatsApp (or has a phone), append a status update message in the DB."""
    if not incident.reporter_phone and incident.source_channel != "whatsapp":
        return
    phone = incident.reporter_phone or "+91-90000-12345"
    lang = incident.original_language or "en"
    status_label = localize_status(incident.status, lang)
    if lang == "te":
        text = f"ResQNet నవీకరణ [{incident.report_code}]: స్థితి = {status_label}. {message_en}"
    elif lang == "hi":
        text = f"ResQNet अपडेट [{incident.report_code}]: स्थिति = {status_label}। {message_en}"
    else:
        text = f"ResQNet Update [{incident.report_code}]: Status = {status_label}. {message_en}"

    db.add(
        WhatsAppMessage(
            session_phone=phone,
            direction="outbound",
            message_type="text",
            language=lang,
            raw_text=text,
            translated_text=message_en,
            menu_state="status_update",
            linked_incident_id=incident.id,
            is_simulated=not get_settings().has_whatsapp_credentials,
        )
    )


def handle_whatsapp_message(
    db: Session,
    phone: str,
    message_type: str = "text",
    text: str = "",
    language: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    confirm_location: Optional[bool] = None,
) -> Dict[str, Any]:
    settings = get_settings()
    is_sim = not settings.has_whatsapp_credentials
    state = _get_session_state(db, phone)
    lang = language or state["language"] or "en"
    menu_state = state["menu_state"]
    linked_inc_id = state["incident_id"]

    clean_text = (text or "").strip()
    lower = clean_text.lower()

    # Log inbound message
    inbound = WhatsAppMessage(
        session_phone=phone,
        direction="inbound",
        message_type=message_type,
        language=lang,
        raw_text=clean_text or (f"Shared location ({latitude}, {longitude})" if latitude is not None else ""),
        shared_lat=latitude,
        shared_lng=longitude,
        menu_state=menu_state,
        linked_incident_id=linked_inc_id,
        is_simulated=is_sim,
    )
    db.add(inbound)
    db.flush()

    reply_text = ""
    next_state = menu_state
    created_incident = None

    # 1. Greeting
    if lower in ("hi", "hello", "start", "menu", "నమస్కారం", "नमस्ते"):
        next_state = "main_menu"
        reply_text = MENUS.get(lang, MENUS["en"])

    # 2. Language selection
    elif lower in ("english", "en"):
        lang = "en"
        next_state = "main_menu"
        reply_text = f"Language set to English.\n\n{MENUS['en']}"
    elif lower in ("telugu", "te", "తెలుగు"):
        lang = "te"
        next_state = "main_menu"
        reply_text = f"భాష తెలుగుకు మార్చబడింది.\n\n{MENUS['te']}"
    elif lower in ("hindi", "hi", "हिंदी"):
        lang = "hi"
        next_state = "main_menu"
        reply_text = f"भाषा हिंदी चुनी गई है।\n\n{MENUS['hi']}"

    # 3. Location confirmation step
    elif menu_state == "awaiting_location_confirmation" and linked_inc_id:
        inc = db.query(Incident).filter(Incident.id == linked_inc_id).first()
        confirmed = confirm_location if confirm_location is not None else (lower in ("yes", "confirm", "y", "అవును", "हाँ", "1"))
        if inc and inc.location:
            inc.location.confirmed_by_user = confirmed
            if confirmed:
                inc.verification_state = "location_confirmed"
                db.add(IncidentTimeline(
                    incident_id=inc.id,
                    event_type="location_confirmed",
                    actor=f"WhatsApp Reporter ({phone})",
                    title="Affected location confirmed via WhatsApp",
                    description=f"Confirmed coordinates ({inc.location.latitude:.4f}, {inc.location.longitude:.4f}).",
                ))
            db.commit()
            # Trigger multi-agent orchestration on confirmed incident!
            orch = coordinator.orchestrate(db, incident=inc)
            summary = orch["summary"]
            next_state = "main_menu"
            if lang == "te":
                reply_text = (
                    f"ధృవీకరించబడింది! మీ నివేదిక ID: {inc.report_code}\n"
                    f"ప్రమాద రకం: {summary['hazard']} | తీవ్రత: {summary['urgency']}\n"
                    f"AI ఏజెంట్లు సమీక్షించాయి మరియు అడ్మిన్ ఆమోదం కోసం రెస్క్యూ సూచన సిద్ధం చేయబడింది."
                )
            elif lang == "hi":
                reply_text = (
                    f"पुष्टि हो गई! आपकी रिपोर्ट ID: {inc.report_code}\n"
                    f"खतरा: {summary['hazard']} | गंभीरता: {summary['urgency']}\n"
                    f"AI एजेंटों ने समीक्षा कर ली है और एडमिन अनुमोदन के लिए बचाव अनुरोध तैयार है।"
                )
            else:
                reply_text = (
                    f"Location confirmed! Report ID: {inc.report_code}\n"
                    f"Hazard: {summary['hazard'].upper()} | Urgency: {summary['urgency'].upper()}\n"
                    f"AI agents have completed triage and prepared rescue coordination for admin approval."
                )
        else:
            next_state = "main_menu"
            reply_text = "No pending incident found. Send HI to start."

    # 4. Shared location coordinates while awaiting location
    elif (message_type == "location" or (latitude is not None and longitude is not None)) and menu_state in ("awaiting_location", "awaiting_emergency_details", "main_menu"):
        lat = latitude if latitude is not None else 16.5015
        lng = longitude if longitude is not None else 80.6392
        inc = db.query(Incident).filter(Incident.id == linked_inc_id).first() if linked_inc_id else None
        if not inc:
            # Create incident directly if user shared location first
            code = f"RESQ-{uuid.uuid4().hex[:4].upper()}"
            loc = Location(
                name=f"WhatsApp Shared Location ({lat:.4f}, {lng:.4f})",
                district="Reported via WhatsApp",
                latitude=lat,
                longitude=lng,
                is_simulated=is_sim,
                confirmed_by_user=False,
            )
            db.add(loc)
            db.flush()
            inc = Incident(
                report_code=code,
                title=f"WhatsApp Emergency Report ({code})",
                original_text=clean_text or "Emergency reported with shared location",
                translated_text=translate_to_english(clean_text or "Emergency reported with shared location", lang)[0],
                original_language=lang,
                hazard_type="flood" if "flood" in clean_text.lower() or "వరద" in clean_text or "बाढ़" in clean_text else "unknown",
                urgency="high",
                status="reported",
                verification_state="unverified",
                source_channel="whatsapp",
                is_simulated=is_sim,
                reporter_phone=phone,
                reporter_lat=lat,
                reporter_lng=lng,
                location_id=loc.id,
            )
            db.add(inc)
            db.flush()
            linked_inc_id = inc.id
            created_incident = inc
        else:
            if inc.location:
                inc.location.latitude = lat
                inc.location.longitude = lng
                inc.location.name = f"WhatsApp Affected Area ({lat:.4f}, {lng:.4f})"
            inc.reporter_lat = lat
            inc.reporter_lng = lng

        db.commit()
        next_state = "awaiting_location_confirmation"
        if lang == "te":
            reply_text = (
                f"స్థానం ({lat:.4f}, {lng:.4f}) స్వీకరించబడింది (నివేదిక {inc.report_code}).\n"
                f"దయచేసి గమనించండి: ఇది మీరు ఉన్న స్థానమా లేక ప్రమాదం జరిగిన ప్రభావిత స్థానమా?\n"
                f"ప్రభావిత స్థానాన్ని నిర్ధారించడానికి 'YES' అని పంపండి."
            )
        elif lang == "hi":
            reply_text = (
                f"स्थान ({lat:.4f}, {lng:.4f}) प्राप्त हुआ (रिपोर्ट {inc.report_code})।\n"
                f"कृपया पुष्टि करें कि यह प्रभावित आपातकालीन स्थान है (रिपोर्टर के स्थान से अलग)।\n"
                f"पुष्टि करने के लिए 'YES' भेजें।"
            )
        else:
            reply_text = (
                f"Coordinates ({lat:.4f}, {lng:.4f}) received for {inc.report_code}.\n"
                f"Please confirm: Is this the AFFECTED emergency location (distinct from your personal reporter location)?\n"
                f"Reply YES to confirm and trigger rescue triage."
            )

    # 5. Menu option selection
    elif clean_text in ("1", "4", "5"):
        next_state = "awaiting_emergency_details"
        if clean_text == "4":
            prefix = {"te": "ఆహారం/నీరు అభ్యర్థన: ", "hi": "भोजन/पानी अनुरोध: "}.get(lang, "Food/Water Request: ")
        elif clean_text == "5":
            prefix = {"te": "వైద్య సహాయం అభ్యర్థన: ", "hi": "चिकित्सा सहायता अनुरोध: "}.get(lang, "Medical Help Request: ")
        else:
            prefix = ""
        if lang == "te":
            reply_text = f"{prefix}దయచేసి అత్యవసర వివరాలను వాయిస్ లేదా టెక్స్ట్ ద్వారా పంపండి (ఉదా: వరద, మంటలు, ఎంతమంది ఉన్నారు) మరియు మీ స్థానాన్ని షేర్ చేయండి."
        elif lang == "hi":
            reply_text = f"{prefix}कृपया आपातकाल का विवरण टेक्स्ट या वॉइस द्वारा भेजें (जैसे बाढ़, आग, फंसे लोग) और स्थान साझा करें।"
        else:
            reply_text = f"{prefix}Please describe the emergency by text or voice (hazard, people affected) and share the location."

    elif clean_text == "2":
        next_state = "main_menu"
        if lang == "te":
            reply_text = "భద్రతా సూచనలు: 1) వరద నీటిలో నడవకండి. 2) విద్యుత్ మెయిన్ ఆఫ్ చేయండి. 3) ఎత్తైన ప్రదేశానికి లేదా సమీప శిబిరానికి వెళ్లండి. 4) అత్యవసర నంబర్ 112 కు కాల్ చేయండి."
        elif lang == "hi":
            reply_text = "सुरक्षा निर्देश: 1) बाढ़ के पानी में न चलें। 2) बिजली का मुख्य स्विच बंद करें। 3) ऊंचे सुरक्षित स्थान या आश्रय में जाएं। 4) हेल्पलाइन 112 पर कॉल करें।"
        else:
            reply_text = "Safety Instructions: 1) Never walk/drive through moving floodwater. 2) Switch off main power if water enters. 3) Move to higher ground or nearest shelter. 4) Dial 112 in life-threatening emergencies."

    elif clean_text == "3":
        next_state = "main_menu"
        shelters = db.query(Shelter).filter(Shelter.status == "Open").limit(3).all()
        lines = [f"- {s.name} (Beds free: {max(0, s.capacity - s.occupancy)})" for s in shelters]
        header = {"te": "సమీప తెరిచిన ఆశ్రయ శిబిరాలు (సిమ్యులేటెడ్):\n", "hi": "नजदीकी खुले आश्रय स्थल (सिमुलेटेड):\n"}.get(
            lang, "Nearest Open Shelters (Simulated Demo Data):\n"
        )
        reply_text = header + ("\n".join(lines) if lines else "No open shelters listed.")

    elif clean_text == "6":
        next_state = "main_menu"
        inc = (
            db.query(Incident).filter(Incident.id == linked_inc_id).first()
            if linked_inc_id
            else db.query(Incident).filter(Incident.reporter_phone == phone).order_by(Incident.id.desc()).first()
        )
        if inc:
            st = localize_status(inc.status, lang)
            reply_text = f"Report {inc.report_code} | Hazard: {inc.hazard_type} | Status: {st} | Verification: {inc.verification_state}"
        else:
            reply_text = "No incident found for this number yet. Send 1 to report an emergency."

    # 6. Emergency text / voice transcript description
    elif menu_state == "awaiting_emergency_details" or len(clean_text) > 12:
        detected_lang = detect_language(clean_text) if not language else lang
        lang = detected_lang
        translated_en, lang = translate_to_english(clean_text, lang)
        code = f"RESQ-{uuid.uuid4().hex[:4].upper()}"
        default_lat = latitude if latitude is not None else 16.5015
        default_lng = longitude if longitude is not None else 80.6392
        loc = Location(
            name="Awaiting WhatsApp Location Confirmation",
            district="Reported via WhatsApp",
            latitude=default_lat,
            longitude=default_lng,
            is_simulated=is_sim,
            confirmed_by_user=False,
        )
        db.add(loc)
        db.flush()

        # Quick hazard hint
        low_tr = f"{translated_en} {clean_text}".lower()
        haz = "flood" if ("flood" in low_tr or "వరద" in clean_text or "बाढ़" in clean_text) else "unknown"

        inc = Incident(
            report_code=code,
            title=f"WhatsApp {haz.title() if haz != 'unknown' else 'Emergency'} Report ({code})",
            original_text=clean_text,
            translated_text=translated_en,
            original_language=lang,
            hazard_type=haz,
            urgency="high" if haz == "flood" else "medium",
            status="reported",
            verification_state="unverified",
            source_channel="whatsapp",
            is_simulated=is_sim,
            reporter_phone=phone,
            location_id=loc.id,
        )
        db.add(inc)
        db.flush()
        db.add(IncidentTimeline(
            incident_id=inc.id,
            event_type="whatsapp_report_received",
            actor=f"WhatsApp ({phone})",
            title=f"Report received in {lang.upper()} via WhatsApp",
            description=f"Original: {clean_text} | Translated: {translated_en}",
        ))
        db.commit()
        linked_inc_id = inc.id
        created_incident = inc

        if latitude is not None and longitude is not None:
            next_state = "awaiting_location_confirmation"
            reply_text = f"Saved report {code}. Please confirm ({latitude:.4f}, {longitude:.4f}) is the affected location by replying YES."
        else:
            next_state = "awaiting_location"
            if lang == "te":
                reply_text = (
                    f"మీ నివేదిక సేవ్ చేయబడింది (ID: {code}).\n"
                    f"అనువాదం: {translated_en}\n"
                    f"దయచేసి ప్రమాదం జరిగిన స్థానాన్ని (Share Location) పంపండి."
                )
            elif lang == "hi":
                reply_text = (
                    f"आपकी रिपोर्ट सहेजी गई है (ID: {code})।\n"
                    f"अनुवाद: {translated_en}\n"
                    f"कृपया प्रभावित स्थान (Share Location) साझा करें।"
                )
            else:
                reply_text = (
                    f"Report saved (ID: {code}).\n"
                    f"Translated: {translated_en}\n"
                    f"Please share the affected location coordinates now."
                )
    else:
        next_state = "main_menu"
        reply_text = MENUS.get(lang, MENUS["en"])

    inbound.menu_state = next_state
    inbound.linked_incident_id = linked_inc_id

    outbound = WhatsAppMessage(
        session_phone=phone,
        direction="outbound",
        message_type="text",
        language=lang,
        raw_text=reply_text,
        translated_text=translate_to_english(reply_text, lang)[0] if lang != "en" else reply_text,
        menu_state=next_state,
        linked_incident_id=linked_inc_id,
        is_simulated=is_sim,
    )
    db.add(outbound)
    db.commit()

    return {
        "mode": "simulator" if is_sim else "cloud_api",
        "phone": phone,
        "language": lang,
        "menu_state": next_state,
        "linked_incident_id": linked_inc_id,
        "created_report_code": created_incident.report_code if created_incident else None,
        "reply": reply_text,
    }
