import json
from typing import Any, Dict, Optional
import httpx

from app.core.config import get_settings


def call_llm_json(system_prompt: str, user_prompt: str, timeout: float = 12.0) -> Optional[Dict[str, Any]]:
    """
    Call configured OpenAI-compatible LLM endpoint if LLM_API_KEY is present.
    Returns None cleanly when no API key is configured or the request fails so
    agents seamlessly fall back to deterministic rule-based logic.
    """
    settings = get_settings()
    if not settings.has_llm_key or settings.LLM_PROVIDER == "none":
        return None

    url = f"{settings.LLM_BASE_URL.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.LLM_API_KEY}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.LLM_MODEL,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            return json.loads(content)
    except Exception:
        return None
