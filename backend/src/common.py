"""Shared AWS clients, JSON helpers, and AI triage utilities for WarmWave."""

from __future__ import annotations

import json
import os
from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

_dynamodb_resource = None
_s3_client = None
_bedrock_client = None


class DecimalEncoder(json.JSONEncoder):
    """Serialize DynamoDB Decimal values as int or float."""

    def default(self, o: Any) -> Any:
        if isinstance(o, Decimal):
            return int(o) if o % 1 == 0 else float(o)
        return super().default(o)


def get_table():
    """Return the shared DynamoDB Table resource."""
    global _dynamodb_resource
    if _dynamodb_resource is None:
        _dynamodb_resource = boto3.resource("dynamodb")
    return _dynamodb_resource.Table(os.environ["TABLE_NAME"])


def get_s3_client():
    """Return the shared S3 client."""
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client("s3")
    return _s3_client


def get_bedrock_client():
    """Return the shared Bedrock Runtime client."""
    global _bedrock_client
    if _bedrock_client is None:
        _bedrock_client = boto3.client("bedrock-runtime")
    return _bedrock_client


def json_response(status_code: int, body: dict[str, Any] | list[Any]) -> dict[str, Any]:
    """Build an API Gateway HTTP API JSON response with CORS headers."""
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
            "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
        },
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def parse_body(event: dict[str, Any]) -> dict[str, Any]:
    """Parse JSON request body from an API Gateway event."""
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8")
    return json.loads(raw)


def _rule_based_triage(entity_type: str, title: str, description: str, city: str) -> dict[str, str]:
    """Deterministic fallback triage when Bedrock is unavailable or not enabled."""
    text = f"{title} {description}".lower()

    if any(word in text for word in ("elderly", "child", "baby", "shiver", "freezing", "urgent", "hospital", "homeless", "night")):
        urgency = "CRITICAL"
    elif any(word in text for word in ("fog", "cold", "blanket", "shelter", "immediate", "today", "tonight")):
        urgency = "HIGH"
    elif any(word in text for word in ("coat", "jacket", "sweater", "heater", "meal")):
        urgency = "MEDIUM"
    else:
        urgency = "LOW"

    if any(word in text for word in ("blanket", "quilt", "razai")):
        category = "BLANKETS"
    elif any(word in text for word in ("coat", "jacket", "sweater", "hoodie", "shawl", "glove", "sock")):
        category = "WINTER_COATS"
    elif any(word in text for word in ("shelter", "bed", "night", "rain basera", "stay")):
        category = "SHELTER_BED"
    elif any(word in text for word in ("food", "meal", "soup", "tea", "chai", "ration")):
        category = "HOT_MEALS"
    elif any(word in text for word in ("heater", "warmer", "stove")):
        category = "HEATER"
    else:
        category = "WINTER_SUPPLIES"

    action = "dispatch nearest shelter volunteer" if entity_type == "NEED" else "route to highest-urgency shelter"
    summary = (
        f"Triaged {entity_type.lower()} in {city or 'target area'} as {urgency} priority "
        f"({category.replace('_', ' ').title()}). Recommended action: {action}."
    )
    return {
        "urgency": urgency,
        "category": category,
        "ai_summary": summary,
        "triage_engine": "rule-fallback",
    }


def triage_with_ai(entity_type: str, title: str, description: str, city: str) -> dict[str, str]:
    """Classify urgency, category, and generate a short dispatch summary via Amazon Bedrock."""
    model_id = os.environ.get("BEDROCK_MODEL_ID", "amazon.nova-micro-v1:0")
    prompt = (
        "You are WarmWave AI, a winter cold-wave disaster relief coordinator.\n"
        f"Item type: {entity_type}\n"
        f"City: {city}\n"
        f"Title: {title}\n"
        f"Description: {description}\n\n"
        "Respond ONLY with valid JSON containing exactly three keys:\n"
        '- "urgency": one of CRITICAL, HIGH, MEDIUM, LOW\n'
        '- "category": one of BLANKETS, WINTER_COATS, SHELTER_BED, HOT_MEALS, HEATER, WINTER_SUPPLIES\n'
        '- "ai_summary": one concise sentence (max 25 words) explaining the triage decision and next step.'
    )
    try:
        client = get_bedrock_client()
        response = client.converse(
            modelId=model_id,
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 180, "temperature": 0.1},
        )
        text = response["output"]["message"]["content"][0]["text"].strip()
        start = text.find("{")
        end = text.rfind("}") + 1
        if start != -1 and end > start:
            parsed = json.loads(text[start:end])
            return {
                "urgency": str(parsed.get("urgency", "HIGH")).upper(),
                "category": str(parsed.get("category", "WINTER_SUPPLIES")).upper(),
                "ai_summary": str(parsed.get("ai_summary", "Triaged by Amazon Bedrock.")),
                "triage_engine": f"bedrock:{model_id}",
            }
    except (ClientError, BotoCoreError, ValueError, KeyError, IndexError):
        pass

    return _rule_based_triage(entity_type, title, description, city)


def generate_shift_briefing(items_list: list[dict[str, Any]]) -> dict[str, Any]:
    """Generate a concise volunteer dispatch briefing from open needs, donations, and shelters."""
    open_needs = [i for i in items_list if i.get("entity_type") == "NEED" and i.get("status") != "COMPLETED"]
    donations = [i for i in items_list if i.get("entity_type") == "DONATION" and i.get("status") != "COMPLETED"]
    shelters = [i for i in items_list if i.get("entity_type") == "SHELTER"]

    critical_count = sum(1 for n in open_needs if n.get("urgency") == "CRITICAL")
    high_count = sum(1 for n in open_needs if n.get("urgency") == "HIGH")
    top_cities = sorted({str(i.get("city", "")) for i in open_needs if i.get("city")})

    context_lines = [
        f"- {i.get('entity_type')} [{i.get('urgency', 'INFO')}] in {i.get('city')}: {i.get('title')} (status: {i.get('status')})"
        for i in (open_needs + donations)[:12]
    ]
    model_id = os.environ.get("BEDROCK_MODEL_ID", "amazon.nova-micro-v1:0")
    prompt = (
        "You are WarmWave AI Coordinator. Summarize this winter relief queue into 3 short actionable bullet points "
        "for night-shift volunteers (priority dispatch, donation routing, shelter readiness). Max 75 words total.\n"
        + ("\n".join(context_lines) if context_lines else "No active needs or donations.")
    )

    try:
        client = get_bedrock_client()
        response = client.converse(
            modelId=model_id,
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 180, "temperature": 0.2},
        )
        briefing_text = response["output"]["message"]["content"][0]["text"].strip()
        if briefing_text:
            return {
                "briefing": briefing_text,
                "engine": f"bedrock:{model_id}",
                "open_needs": len(open_needs),
                "critical_needs": critical_count,
                "active_donations": len(donations),
                "shelters": len(shelters),
            }
    except (ClientError, BotoCoreError, ValueError, KeyError, IndexError):
        pass

    if not open_needs and not donations:
        fallback = (
            "1. All active winter needs are currently resolved.\n"
            f"2. {len(shelters)} shelter(s) remain on standby for cold-wave intake.\n"
            "3. Monitor the Cold-Wave Radar for sudden evening temperature drops."
        )
    else:
        cities_label = ", ".join(top_cities) if top_cities else "active zones"
        fallback = (
            f"1. Priority Dispatch: {critical_count} CRITICAL and {high_count} HIGH urgency need(s) open across {cities_label}.\n"
            f"2. Supply Routing: {len(donations)} pledged donation(s) ready for pickup and shelter drop-off.\n"
            f"3. Shelter Capacity: {len(shelters)} registered shelter(s) available for immediate night referrals."
        )

    return {
        "briefing": fallback,
        "engine": "rule-fallback",
        "open_needs": len(open_needs),
        "critical_needs": critical_count,
        "active_donations": len(donations),
        "shelters": len(shelters),
    }
