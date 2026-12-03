"""Export router: PDF export of the investigation file."""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.models.schema import PipelineResult
from app.services.pdf_export import render_pdf

router = APIRouter()

_executor = ThreadPoolExecutor(max_workers=2)


@router.post("/pdf")
async def export_pdf(result: PipelineResult) -> Response:
    """Render the investigation file to PDF.

    Returns HTTP 504 if rendering exceeds 30 seconds.
    """
    loop = asyncio.get_event_loop()
    try:
        pdf_bytes = await asyncio.wait_for(
            loop.run_in_executor(_executor, render_pdf, result),
            timeout=30.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="PDF export timed out.")

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=investigation-file.pdf"},
    )
