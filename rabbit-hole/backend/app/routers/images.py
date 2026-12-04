"""Serve validated card images from the backend origin (Requirement 3.9)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response

from app.services.image_store import get_image_store

router = APIRouter()

_CACHE_CONTROL = "public, max-age=31536000, immutable"


@router.get("/{image_id}")
async def get_image(image_id: str) -> Response:
    stored = get_image_store().get(image_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Image not found")
    return Response(
        content=stored.content,
        media_type=stored.content_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": _CACHE_CONTROL,
        },
    )
