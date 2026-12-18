"""Health check and live Cold-Wave & Fog Risk Radar endpoint."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

from common import json_response

CITIES = [
    {"name": "New Delhi", "lat": 28.6139, "lon": 77.2090},
    {"name": "Lucknow", "lat": 26.8467, "lon": 80.9462},
    {"name": "Jaipur", "lat": 26.9124, "lon": 75.7873},
    {"name": "Chandigarh", "lat": 30.7333, "lon": 76.7794},
    {"name": "Patna", "lat": 25.5941, "lon": 85.1376},
    {"name": "Shimla", "lat": 31.1048, "lon": 77.1734},
]

FOG_CODES = {45, 48}


def _compute_risk(temp_c: float, weather_code: int, wind_kmh: float) -> dict[str, str]:
    """Compute cold-wave and fog risk level and localized advisory."""
    has_fog = weather_code in FOG_CODES
    if temp_c <= 4.0 or (temp_c <= 7.0 and has_fog):
        return {
            "risk_level": "SEVERE",
            "advisory": "Severe cold-wave/fog alert. Prioritize night shelter beds, thermal blankets, and reflective volunteer gear.",
        }
    if temp_c <= 10.0 or has_fog:
        return {
            "risk_level": "HIGH",
            "advisory": "High winter chill risk. Increase evening blanket distribution and check elderly/outdoor workers.",
        }
    if temp_c <= 15.0 or wind_kmh >= 20.0:
        return {
            "risk_level": "MODERATE",
            "advisory": "Cool night conditions expected. Pre-position coats and hot meal kits at transit hubs.",
        }
    return {
        "risk_level": "LOW",
        "advisory": "Mild winter conditions. Focus on inventory restocking and shelter readiness.",
    }


def _fetch_city_weather(city: dict[str, Any]) -> dict[str, Any]:
    """Fetch current weather from Open-Meteo with a safe fallback."""
    url = (
        f"https://api.open-meteo.com/v1/forecast?"
        f"latitude={city['lat']}&longitude={city['lon']}"
        f"&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code"
    )
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "WarmWave-Hackathon/1.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        current = payload["current"]
        temp_c = float(current["temperature_2m"])
        humidity = int(current["relative_humidity_2m"])
        wind_kmh = float(current["wind_speed_10m"])
        weather_code = int(current["weather_code"])
        source = "open-meteo-live"
    except (urllib.error.URLError, TimeoutError, KeyError, ValueError):
        temp_c = 7.5 if city["name"] != "Shimla" else 2.0
        humidity = 84
        wind_kmh = 11.0
        weather_code = 45
        source = "fallback-estimate"

    risk = _compute_risk(temp_c, weather_code, wind_kmh)
    return {
        "city": city["name"],
        "lat": city["lat"],
        "lon": city["lon"],
        "temperature_c": round(temp_c, 1),
        "humidity_pct": humidity,
        "wind_kmh": round(wind_kmh, 1),
        "fog_detected": weather_code in FOG_CODES,
        "risk_level": risk["risk_level"],
        "advisory": risk["advisory"],
        "source": source,
    }


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Route /health and /radar requests."""
    raw_path = event.get("rawPath", "")
    if raw_path.endswith("/health"):
        return json_response(
            200,
            {
                "status": "ok",
                "service": "WarmWave API",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        )

    cities_weather = [_fetch_city_weather(city) for city in CITIES]
    return json_response(
        200,
        {
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "cities": cities_weather,
        },
    )
