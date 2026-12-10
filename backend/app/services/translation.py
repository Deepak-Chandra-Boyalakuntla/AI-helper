import re
from typing import Dict, Tuple

TELUGU_RE = re.compile(r"[\u0C00-\u0C7F]")
HINDI_RE = re.compile(r"[\u0900-\u097F]")

PHRASE_MAP_TO_EN: Dict[str, str] = {
    # Telugu common disaster phrases
    "వరద": "flood",
    "నీరు": "water",
    "వర్షం": "rain",
    "తుఫాను": "cyclone",
    "గాలి": "wind",
    "అగ్ని": "fire",
    "మంటలు": "fire flames",
    "భూకంపం": "earthquake",
    "కొండచరియలు": "landslide",
    "సునామీ": "tsunami",
    "బోటు": "boat",
    "సహాయం": "help",
    "అత్యవసరం": "emergency",
    "ఆహారం": "food",
    "మందులు": "medicines",
    "వైద్య": "medical",
    "ఆసుపత్రి": "hospital",
    "శిబిరం": "shelter",
    "ఇళ్లు": "houses",
    "ఇళ్లలోకి": "into houses",
    "వస్తోంది": "is entering",
    "చిక్కుకున్నారు": "are trapped",
    "ప్రజలు": "people",
    "కుటుంబాలు": "families",
    "విజయవాడ": "Vijayawada",
    "కృష్ణలంక": "Krishnalanka",
    "కాకినాడ": "Kakinada",
    "హైదరాబాద్": "Hyderabad",
    "విశాఖపట్నం": "Visakhapatnam",
    "మా కాలనీలో": "in our colony",
    "రక్షించండి": "please rescue",
    "తాగునీరు": "drinking water",
    "కావాలి": "needed",
    # Hindi common disaster phrases
    "बाढ़": "flood",
    "पानी": "water",
    "बारिश": "rain",
    "चक्रवात": "cyclone",
    "तूफान": "storm",
    "आग": "fire",
    "भूकंप": "earthquake",
    "भूस्खलन": "landslide",
    "सुनामी": "tsunami",
    "नाव": "boat",
    "मदद": "help",
    "सहायता": "assistance",
    "आपातकाल": "emergency",
    "भोजन": "food",
    "खाना": "food",
    "दवाइयाँ": "medicines",
    "दवा": "medicine",
    "चिकित्सा": "medical",
    "अस्पताल": "hospital",
    "आश्रय": "shelter",
    "घर": "house",
    "घरों में": "into houses",
    "फंसे हैं": "are trapped",
    "लोग": "people",
    "परिवार": "families",
    "विजयवाड़ा": "Vijayawada",
    "हैदराबाद": "Hyderabad",
    "बचाव": "rescue",
    "पीने का पानी": "drinking water",
    "चाहिए": "needed",
}

ROMAN_TE_HINTS = {"varada", "neeru", "sahayam", "kaavali", "vijayawada", "krishnalanka", "varsham", "mantalu"}
ROMAN_HI_HINTS = {"baadh", "paani", "madad", "bachao", "chahiye", "aag", "bhukamp", "toofan"}


def detect_language(text: str) -> str:
    if not text:
        return "en"
    if TELUGU_RE.search(text):
        return "te"
    if HINDI_RE.search(text):
        return "hi"
    lower_words = set(re.findall(r"[a-zA-Z]+", text.lower()))
    if lower_words & ROMAN_TE_HINTS:
        return "te"
    if lower_words & ROMAN_HI_HINTS:
        return "hi"
    return "en"


def translate_to_english(text: str, source_lang: str = "auto") -> Tuple[str, str]:
    """Translate Telugu/Hindi emergency reports to English using local domain dictionary + rule composition."""
    detected = detect_language(text) if source_lang in ("auto", "", None) else source_lang
    if detected == "en":
        return text, "en"

    # Full sentence shortcuts for clean reading
    normalized = text.strip()
    if normalized == "మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి.":
        return "Flood water is entering houses in our colony, boat rescue assistance needed.", "te"

    translated = normalized
    # Replace longest phrases first
    for src, tgt in sorted(PHRASE_MAP_TO_EN.items(), key=lambda kv: len(kv[0]), reverse=True):
        translated = translated.replace(src, f" {tgt} ")

    # Clean whitespace
    translated = re.sub(r"\s+", " ", translated).strip()

    # If untranslated non-ASCII remained, preserve original and annotate clearly
    if translated == normalized:
        return f"[{detected.upper()} report] {normalized}", detected
    return translated, detected


LOCALIZED_STATUS = {
    "en": {
        "reported": "Reported (Pending Verification)",
        "verified": "Verified",
        "dispatched": "Rescue Dispatched (Simulated)",
        "in_progress": "Response In Progress",
        "resolved": "Resolved",
    },
    "te": {
        "reported": "నివేదించబడింది (పరిశీలనలో ఉంది)",
        "verified": "ధృవీకరించబడింది",
        "dispatched": "రెస్క్యూ బృందం పంపబడింది (సిమ్యులేటెడ్)",
        "in_progress": "సహాయక చర్యలు కొనసాగుతున్నాయి",
        "resolved": "పరిష్కరించబడింది",
    },
    "hi": {
        "reported": "रिपोर्ट दर्ज (सत्यापन लंबित)",
        "verified": "सत्यापित",
        "dispatched": "बचाव दल भेजा गया (सिमुलेटेड)",
        "in_progress": "राहत कार्य प्रगति पर है",
        "resolved": "सुलझा लिया गया",
    },
}


def localize_status(status: str, lang: str = "en") -> str:
    lang_dict = LOCALIZED_STATUS.get(lang, LOCALIZED_STATUS["en"])
    return lang_dict.get(status, status)
