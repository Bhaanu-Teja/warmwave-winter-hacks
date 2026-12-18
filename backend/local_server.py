"""Local HTTP dev server for WarmWave so you can test everything before AWS account verification completes."""

from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

SRC_DIR = Path(__file__).resolve().parent / "src"
sys.path.insert(0, str(SRC_DIR))

os.environ.setdefault("TABLE_NAME", "WarmWaveLocal")
os.environ.setdefault("BUCKET_NAME", "warmwave-local")
os.environ.setdefault("BEDROCK_MODEL_ID", "amazon.nova-micro-v1:0")

DB_FILE = Path(__file__).resolve().parent / "local_db.json"


class _LocalTable:
    """Minimal DynamoDB-compatible local JSON file table for offline development."""

    def __init__(self, path: Path) -> None:
        self.path = path
        if not self.path.exists():
            self.path.write_text("[]", encoding="utf-8")

    def _load(self) -> list[dict[str, Any]]:
        return json.loads(self.path.read_text(encoding="utf-8"))

    def _save(self, items: list[dict[str, Any]]) -> None:
        self.path.write_text(json.dumps(items, indent=2), encoding="utf-8")

    def query(self, **kwargs: Any) -> dict[str, Any]:
        items = self._load()
        # Filter by entity_type when Key("entity_type").eq(...) is used
        expr = kwargs.get("KeyConditionExpression")
        if expr is not None and hasattr(expr, "_values"):
            target_type = expr._values[1]
            items = [i for i in items if i.get("entity_type") == target_type]
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        limit = kwargs.get("Limit", 50)
        return {"Items": items[:limit]}

    def put_item(self, Item: dict[str, Any]) -> None:
        items = [i for i in self._load() if not (i.get("pk") == Item.get("pk") and i.get("sk") == Item.get("sk"))]
        items.append(Item)
        self._save(items)

    def update_item(self, Key: dict[str, str], ExpressionAttributeValues: dict[str, Any], **_kwargs: Any) -> dict[str, Any]:
        items = self._load()
        for item in items:
            if item.get("pk") == Key.get("pk") and item.get("sk") == Key.get("sk"):
                item["status"] = ExpressionAttributeValues[":s"]
                item["updated_at"] = ExpressionAttributeValues[":u"]
                self._save(items)
                return {"Attributes": item}
        raise KeyError("Item not found")


import common  # noqa: E402
import items as items_handler  # noqa: E402
import radar as radar_handler  # noqa: E402

_LOCAL_TABLE = _LocalTable(DB_FILE)
common.get_table = lambda: _LOCAL_TABLE  # type: ignore[assignment]
items_handler.get_table = lambda: _LOCAL_TABLE  # type: ignore[assignment]


class WarmWaveHandler(BaseHTTPRequestHandler):
    """Route local HTTP requests to the AWS Lambda handlers."""

    def _dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        query = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"

        if method == "OPTIONS":
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS")
            self.end_headers()
            return

        path_params: dict[str, str] = {}
        if path.startswith("/items/") and len(path.split("/")) == 3:
            path_params["id"] = path.split("/")[2]

        event = {
            "rawPath": path,
            "queryStringParameters": query,
            "pathParameters": path_params,
            "body": body,
            "requestContext": {"http": {"method": method}},
        }

        if path in ("/health", "/radar"):
            resp = radar_handler.lambda_handler(event, None)
        elif path == "/upload-url":
            resp = common.json_response(
                400,
                {"error": "Direct S3 upload requires AWS account activation. Text requests work locally!"},
            )
        else:
            resp = items_handler.lambda_handler(event, None)

        self.send_response(int(resp["statusCode"]))
        for k, v in resp.get("headers", {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(resp["body"].encode("utf-8"))

    def do_OPTIONS(self) -> None:
        self._dispatch("OPTIONS")

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PATCH(self) -> None:
        self._dispatch("PATCH")


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 8000), WarmWaveHandler)
    print("WarmWave local backend running at http://127.0.0.1:8000")
    server.serve_forever()
