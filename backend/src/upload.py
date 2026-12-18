"""Generate S3 pre-signed URLs for direct browser image uploads."""

from __future__ import annotations

import os
import uuid
from typing import Any

from botocore.exceptions import ClientError

from common import get_s3_client, json_response, parse_body

ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Return a pre-signed PUT URL and a read URL for an uploaded photo."""
    try:
        body = parse_body(event)
        content_type = body.get("content_type", "image/jpeg")
        if content_type not in ALLOWED_CONTENT_TYPES:
            return json_response(400, {"error": "Unsupported content_type. Use image/jpeg, image/png, or image/webp."})

        ext = ALLOWED_CONTENT_TYPES[content_type]
        object_key = f"uploads/{uuid.uuid4().hex}.{ext}"
        bucket = os.environ["BUCKET_NAME"]
        s3 = get_s3_client()

        upload_url = s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={"Bucket": bucket, "Key": object_key, "ContentType": content_type},
            ExpiresIn=300,
        )
        view_url = s3.generate_presigned_url(
            ClientMethod="get_object",
            Params={"Bucket": bucket, "Key": object_key},
            ExpiresIn=86400,
        )
        return json_response(
            200,
            {
                "upload_url": upload_url,
                "view_url": view_url,
                "object_key": object_key,
            },
        )
    except ClientError as exc:
        return json_response(500, {"error": f"S3 error: {exc.response['Error']['Message']}"})
    except ValueError as exc:
        return json_response(400, {"error": str(exc)})
