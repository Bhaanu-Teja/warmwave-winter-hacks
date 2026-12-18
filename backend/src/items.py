"""DynamoDB CRUD, AI triage, and shelter matching for WarmWave items."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from common import generate_shift_briefing, get_table, json_response, parse_body, triage_with_ai

VALID_TYPES = {"NEED", "DONATION", "SHELTER"}
VALID_STATUSES = {"OPEN", "MATCHED", "DISPATCHED", "COMPLETED"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _find_matching_shelter(table, city: str) -> dict[str, Any] | None:
    """Find an open shelter in the same city (case-insensitive) for auto-matching."""
    resp = table.query(
        IndexName="EntityTypeIndex",
        KeyConditionExpression=Key("entity_type").eq("SHELTER"),
        ScanIndexForward=False,
        Limit=25,
    )
    shelters = resp.get("Items", [])
    target = city.strip().lower()
    for shelter in shelters:
        if shelter.get("city", "").strip().lower() == target:
            return shelter
    return shelters[0] if shelters else None


def _list_items(event: dict[str, Any]) -> dict[str, Any]:
    params = event.get("queryStringParameters") or {}
    entity_type = (params.get("type") or "").upper()
    table = get_table()

    if entity_type in VALID_TYPES:
        resp = table.query(
            IndexName="EntityTypeIndex",
            KeyConditionExpression=Key("entity_type").eq(entity_type),
            ScanIndexForward=False,
            Limit=50,
        )
        items = resp.get("Items", [])
    else:
        items = []
        for etype in ("NEED", "DONATION", "SHELTER"):
            resp = table.query(
                IndexName="EntityTypeIndex",
                KeyConditionExpression=Key("entity_type").eq(etype),
                ScanIndexForward=False,
                Limit=25,
            )
            items.extend(resp.get("Items", []))
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)

    return json_response(200, {"items": items, "count": len(items)})


def _create_item(event: dict[str, Any]) -> dict[str, Any]:
    body = parse_body(event)
    entity_type = str(body.get("entity_type", "NEED")).upper()
    if entity_type not in VALID_TYPES:
        return json_response(400, {"error": f"entity_type must be one of {sorted(VALID_TYPES)}"})

    title = str(body.get("title", "")).strip()
    city = str(body.get("city", "New Delhi")).strip()
    description = str(body.get("description", "")).strip()
    location = str(body.get("location", "")).strip()
    contact = str(body.get("contact", "")).strip()
    quantity = int(body.get("quantity", 1))
    image_url = str(body.get("image_url", "")).strip()

    if not title:
        return json_response(400, {"error": "title is required"})

    item_id = uuid.uuid4().hex[:10]
    created_at = _now_iso()
    table = get_table()

    item: dict[str, Any] = {
        "pk": f"{entity_type}#{item_id}",
        "sk": "META",
        "id": item_id,
        "entity_type": entity_type,
        "title": title,
        "description": description,
        "city": city,
        "location": location or city,
        "contact": contact or "Volunteer Desk",
        "quantity": quantity,
        "status": "OPEN",
        "image_url": image_url,
        "created_at": created_at,
        "updated_at": created_at,
    }

    if entity_type in ("NEED", "DONATION"):
        triage = triage_with_ai(entity_type, title, description, city)
        item.update(triage)
        matched_shelter = _find_matching_shelter(table, city)
        if matched_shelter:
            item["matched_shelter_id"] = matched_shelter["id"]
            item["matched_shelter_name"] = matched_shelter["title"]
    else:
        item["urgency"] = "INFO"
        item["category"] = "SHELTER_BED"
        item["ai_summary"] = f"Active winter shelter in {city} with capacity for {quantity} beds."
        item["triage_engine"] = "shelter-registry"

    table.put_item(Item=item)
    return json_response(201, {"item": item})


def _update_item(event: dict[str, Any]) -> dict[str, Any]:
    path_params = event.get("pathParameters") or {}
    item_id = path_params.get("id", "").strip()
    body = parse_body(event)
    entity_type = str(body.get("entity_type", "")).upper()
    new_status = str(body.get("status", "")).upper()

    if not item_id or entity_type not in VALID_TYPES:
        return json_response(400, {"error": "Valid id path parameter and entity_type in body are required"})
    if new_status not in VALID_STATUSES:
        return json_response(400, {"error": f"status must be one of {sorted(VALID_STATUSES)}"})

    table = get_table()
    pk = f"{entity_type}#{item_id}"
    try:
        resp = table.update_item(
            Key={"pk": pk, "sk": "META"},
            UpdateExpression="SET #s = :s, updated_at = :u",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": new_status, ":u": _now_iso()},
            ConditionExpression="attribute_exists(pk)",
            ReturnValues="ALL_NEW",
        )
        return json_response(200, {"item": resp["Attributes"]})
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return json_response(404, {"error": "Item not found"})
        raise


def _seed_demo_data() -> dict[str, Any]:
    """Populate realistic sample shelters, needs, and donations for quick demo."""
    table = get_table()
    samples = [
        {
            "id": "sh-delhi-01",
            "entity_type": "SHELTER",
            "title": "Kashmere Gate Night Shelter (Rain Basera)",
            "description": "24/7 heated winter shelter near ISBT with thermal mats and hot tea.",
            "city": "New Delhi",
            "location": "ISBT Kashmere Gate, Gate 3",
            "contact": "+91-98100-11223",
            "quantity": 45,
            "status": "OPEN",
            "urgency": "INFO",
            "category": "SHELTER_BED",
            "ai_summary": "Active winter shelter in New Delhi with 45 available beds.",
            "triage_engine": "shelter-registry",
        },
        {
            "id": "sh-lucknow-01",
            "entity_type": "SHELTER",
            "title": "Charbagh Winter Relief Hub",
            "description": "Community night shelter serving railway passengers and daily-wage workers.",
            "city": "Lucknow",
            "location": "Charbagh Station Road",
            "contact": "+91-94150-33445",
            "quantity": 30,
            "status": "OPEN",
            "urgency": "INFO",
            "category": "SHELTER_BED",
            "ai_summary": "Active winter shelter in Lucknow with 30 available beds.",
            "triage_engine": "shelter-registry",
        },
        {
            "id": "nd-delhi-01",
            "entity_type": "NEED",
            "title": "Urgent blankets needed for elderly group near AIIMS",
            "description": "6 elderly citizens sleeping near the metro underpass in dense fog.",
            "city": "New Delhi",
            "location": "AIIMS Metro Gate 2 Underpass",
            "contact": "Volunteer Arjun",
            "quantity": 8,
            "status": "OPEN",
            "urgency": "CRITICAL",
            "category": "BLANKETS",
            "ai_summary": "CRITICAL priority (Blankets). Elderly individuals exposed to fog; dispatch nearest shelter volunteer.",
            "triage_engine": "demo-seed",
            "matched_shelter_id": "sh-delhi-01",
            "matched_shelter_name": "Kashmere Gate Night Shelter (Rain Basera)",
        },
        {
            "id": "dn-delhi-01",
            "entity_type": "DONATION",
            "title": "15 Heavy Woollen Blankets & 10 Winter Jackets",
            "description": "Clean packed winter coats and woollen blankets ready for pickup in South Delhi.",
            "city": "New Delhi",
            "location": "Hauz Khas Enclave, Block C",
            "contact": "Ananya Verma",
            "quantity": 25,
            "status": "MATCHED",
            "urgency": "HIGH",
            "category": "BLANKETS",
            "ai_summary": "HIGH priority donation in New Delhi. Route directly to Kashmere Gate Night Shelter.",
            "triage_engine": "demo-seed",
            "matched_shelter_id": "sh-delhi-01",
            "matched_shelter_name": "Kashmere Gate Night Shelter (Rain Basera)",
        },
    ]

    now = _now_iso()
    for sample in samples:
        item = {
            **sample,
            "pk": f"{sample['entity_type']}#{sample['id']}",
            "sk": "META",
            "image_url": "",
            "created_at": now,
            "updated_at": now,
        }
        table.put_item(Item=item)

    return json_response(200, {"seeded": len(samples)})


def _shift_briefing() -> dict[str, Any]:
    """Build an AI volunteer shift briefing from all current DynamoDB items."""
    table = get_table()
    all_items: list[dict[str, Any]] = []
    for etype in ("NEED", "DONATION", "SHELTER"):
        resp = table.query(
            IndexName="EntityTypeIndex",
            KeyConditionExpression=Key("entity_type").eq(etype),
            ScanIndexForward=False,
            Limit=25,
        )
        all_items.extend(resp.get("Items", []))
    return json_response(200, generate_shift_briefing(all_items))


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Route /items, /seed, and /briefing requests."""
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
    raw_path = event.get("rawPath", "")

    try:
        if method == "POST" and raw_path.endswith("/seed"):
            return _seed_demo_data()
        if method == "POST" and raw_path.endswith("/briefing"):
            return _shift_briefing()
        if method == "GET":
            return _list_items(event)
        if method == "POST":
            return _create_item(event)
        if method == "PATCH":
            return _update_item(event)
        return json_response(405, {"error": f"Method {method} not allowed"})
    except ClientError as exc:
        return json_response(500, {"error": f"DynamoDB error: {exc.response['Error']['Message']}"})
    except ValueError as exc:
        return json_response(400, {"error": str(exc)})
