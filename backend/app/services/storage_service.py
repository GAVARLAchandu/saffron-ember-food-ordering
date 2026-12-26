"""Supabase Storage service for food product image uploads."""

import logging
from typing import Dict
import uuid

from fastapi import HTTPException, UploadFile, status
from supabase import Client

from app.config import Settings, get_settings
from app.schemas.product import ImageUploadOut

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_TYPES: Dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def _matches_magic_bytes(content: bytes, content_type: str) -> bool:
    if len(content) < 12:
        return False
    if content_type in ("image/jpeg", "image/jpg"):
        return content[:3] == b"\xff\xd8\xff"
    if content_type == "image/png":
        return content[:8] == b"\x89PNG\r\n\x1a\n"
    if content_type == "image/webp":
        return content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False


async def upload_product_image(
    supabase: Client,
    file: UploadFile,
    settings: Settings | None = None,
) -> ImageUploadOut:
    cfg = settings or get_settings()
    content_type = (file.content_type or "").lower().strip()

    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload a JPEG, PNG, or WebP image.",
        )

    content = await file.read()
    size = len(content)
    if size == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if size > cfg.max_image_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {cfg.max_image_size_bytes // (1024 * 1024)} MB.",
        )
    if not _matches_magic_bytes(content, content_type):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match the declared image format.",
        )

    ext = ALLOWED_IMAGE_TYPES[content_type]
    object_path = f"dishes/{uuid.uuid4().hex}{ext}"
    bucket = cfg.supabase_storage_bucket

    try:
        supabase.storage.from_(bucket).upload(
            path=object_path,
            file=content,
            file_options={
                "content-type": "image/jpeg" if content_type == "image/jpg" else content_type,
                "upsert": "false",
            },
        )
        public_url = supabase.storage.from_(bucket).get_public_url(object_path)
    except Exception as exc:
        logger.exception("Failed uploading image to Supabase Storage bucket '%s'", bucket)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                f"Could not upload image to storage bucket '{bucket}'. "
                "Verify database/policies.sql has been executed in Supabase."
            ),
        ) from exc

    return ImageUploadOut(
        image_url=public_url,
        path=object_path,
        bucket=bucket,
        content_type=content_type,
        size_bytes=size,
    )
