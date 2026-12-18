"""Unit tests for WarmWave Lambda handlers and AI triage logic."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

SRC_DIR = Path(__file__).resolve().parent.parent / "src"
sys.path.insert(0, str(SRC_DIR))

os.environ.setdefault("TABLE_NAME", "WarmWaveTest")
os.environ.setdefault("BUCKET_NAME", "warmwave-test-bucket")
os.environ.setdefault("BEDROCK_MODEL_ID", "amazon.nova-micro-v1:0")

import common  # noqa: E402
import items  # noqa: E402
import radar  # noqa: E402


class TestWarmWaveBackend(unittest.TestCase):
    """Verify radar risk scoring, AI triage fallback, and item handlers."""

    def test_compute_risk_severe_on_freezing_temp(self) -> None:
        result = radar._compute_risk(temp_c=3.0, weather_code=0, wind_kmh=5.0)
        self.assertEqual(result["risk_level"], "SEVERE")

    def test_compute_risk_high_on_fog(self) -> None:
        result = radar._compute_risk(temp_c=11.0, weather_code=45, wind_kmh=6.0)
        self.assertEqual(result["risk_level"], "HIGH")

    def test_rule_based_triage_critical_need(self) -> None:
        triage = common._rule_based_triage(
            entity_type="NEED",
            title="Elderly person shivering near bus stand",
            description="Needs urgent thermal blanket tonight",
            city="New Delhi",
        )
        self.assertEqual(triage["urgency"], "CRITICAL")
        self.assertEqual(triage["category"], "BLANKETS")
        self.assertEqual(triage["triage_engine"], "rule-fallback")

    def test_health_endpoint(self) -> None:
        resp = radar.lambda_handler({"rawPath": "/health"}, None)
        self.assertEqual(resp["statusCode"], 200)
        body = json.loads(resp["body"])
        self.assertEqual(body["status"], "ok")

    def test_create_item_validates_missing_title(self) -> None:
        event = {
            "rawPath": "/items",
            "requestContext": {"http": {"method": "POST"}},
            "body": json.dumps({"entity_type": "NEED", "title": ""}),
        }
        resp = items.lambda_handler(event, None)
        self.assertEqual(resp["statusCode"], 400)

    def test_create_need_matches_shelter_and_saves_to_dynamodb(self) -> None:
        mock_table = MagicMock()
        mock_table.query.return_value = {
            "Items": [{"id": "sh-1", "title": "Kashmere Gate Shelter", "city": "New Delhi"}]
        }
        with patch.object(items, "get_table", return_value=mock_table), patch.object(
            items,
            "triage_with_ai",
            return_value={
                "urgency": "HIGH",
                "category": "BLANKETS",
                "ai_summary": "Dispatch blanket to Kashmere Gate.",
                "triage_engine": "rule-fallback",
            },
        ):
            event = {
                "rawPath": "/items",
                "requestContext": {"http": {"method": "POST"}},
                "body": json.dumps(
                    {
                        "entity_type": "NEED",
                        "title": "Need 5 blankets",
                        "city": "New Delhi",
                        "quantity": 5,
                    }
                ),
            }
            resp = items.lambda_handler(event, None)
            self.assertEqual(resp["statusCode"], 201)
            body = json.loads(resp["body"])
            self.assertEqual(body["item"]["matched_shelter_id"], "sh-1")
            mock_table.put_item.assert_called_once()

    def test_shift_briefing_endpoint(self) -> None:
        mock_table = MagicMock()
        mock_table.query.side_effect = [
            {"Items": [{"entity_type": "NEED", "urgency": "CRITICAL", "city": "New Delhi", "title": "Blankets", "status": "OPEN"}]},
            {"Items": [{"entity_type": "DONATION", "urgency": "HIGH", "city": "New Delhi", "title": "Coats", "status": "OPEN"}]},
            {"Items": [{"entity_type": "SHELTER", "city": "New Delhi", "title": "Rain Basera", "status": "OPEN"}]},
        ]
        with patch.object(items, "get_table", return_value=mock_table):
            resp = items.lambda_handler(
                {"rawPath": "/briefing", "requestContext": {"http": {"method": "POST"}}},
                None,
            )
            self.assertEqual(resp["statusCode"], 200)
            body = json.loads(resp["body"])
            self.assertEqual(body["critical_needs"], 1)
            self.assertIn("Priority Dispatch", body["briefing"])


if __name__ == "__main__":
    unittest.main()
