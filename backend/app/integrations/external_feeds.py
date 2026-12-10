from datetime import datetime, timezone
from typing import Any, Dict
import httpx

from app.core.config import get_settings


def fetch_weather_snapshot(lat: float, lng: float) -> Dict[str, Any]:
    """
    Fetch real weather data from Open-Meteo if ENABLE_EXTERNAL_FEEDS=true,
    otherwise return a clearly labeled DEMO MODE simulated weather snapshot.
    """
    settings = get_settings()
    now_iso = datetime.now(timezone.utc).isoformat()

    if settings.ENABLE_EXTERNAL_FEEDS:
        try:
            url = (
                f"{settings.OPEN_METEO_BASE_URL}/forecast"
                f"?latitude={lat}&longitude={lng}&current=temperature_2m,precipitation,rain,wind_speed_10m"
            )
            with httpx.Client(timeout=6.0) as client:
                resp = client.get(url)
                resp.raise_for_status()
                cur = resp.json().get("current", {})
                return {
                    "source": "Open-Meteo Live API",
                    "mode": "live",
                    "last_updated": cur.get("time", now_iso),
                    "temperature_c": cur.get("temperature_2m"),
                    "precipitation_mm": cur.get("precipitation", 0.0),
                    "rain_mm": cur.get("rain", 0.0),
                    "wind_speed_kmh": cur.get("wind_speed_10m", 0.0),
                }
        except Exception as exc:
            return {
                "source": f"Simulated Weather Fallback (Open-Meteo unreachable: {type(exc).__name__})",
                "mode": "simulated",
                "last_updated": now_iso,
                "temperature_c": 27.5,
                "precipitation_mm": 38.4,
                "rain_mm": 36.0,
                "wind_speed_kmh": 42.0,
            }

    return {
        "source": "ResQNet Simulated Meteorology Feed (DEMO MODE)",
        "mode": "simulated",
        "last_updated": now_iso,
        "temperature_c": 27.2,
        "precipitation_mm": 44.5,
        "rain_mm": 42.0,
        "wind_speed_kmh": 48.0,
    }


def fetch_earthquake_feed() -> Dict[str, Any]:
    """
    Fetch USGS M4.5+ earthquake feed if ENABLE_EXTERNAL_FEEDS=true,
    else return clearly labeled DEMO MODE feed status.
    Never claims AI can predict earthquakes.
    """
    settings = get_settings()
    now_iso = datetime.now(timezone.utc).isoformat()
    if settings.ENABLE_EXTERNAL_FEEDS:
        try:
            with httpx.Client(timeout=6.0) as client:
                resp = client.get(settings.USGS_EARTHQUAKE_FEED_URL)
                resp.raise_for_status()
                features = resp.json().get("features", [])[:5]
                events = [
                    {
                        "id": f.get("id"),
                        "place": f.get("properties", {}).get("place"),
                        "magnitude": f.get("properties", {}).get("mag"),
                        "time_ms": f.get("properties", {}).get("time"),
                    }
                    for f in features
                ]
                return {
                    "source": "USGS Earthquake Hazards Program (Live)",
                    "mode": "live",
                    "last_updated": now_iso,
                    "note": "Seismic data is observational only; earthquakes cannot be predicted.",
                    "events": events,
                }
        except Exception:
            pass

    return {
        "source": "ResQNet Simulated Seismic Monitor (DEMO MODE)",
        "mode": "simulated",
        "last_updated": now_iso,
        "note": "Earthquakes cannot be accurately predicted by AI. Only post-detection and preparedness guidance are provided.",
        "events": [],
    }
