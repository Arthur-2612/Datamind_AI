"""System information the frontend needs to adapt its behavior."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.config import Settings, get_settings

router = APIRouter(prefix="/system", tags=["system"])

SUPPORTED_UPLOAD_FORMATS = ["csv", "xlsx", "parquet", "json"]


class UploadLimits(BaseModel):
    max_bytes: int
    max_rows: int
    max_columns: int
    formats: list[str]


class Capabilities(BaseModel):
    llm_configured: bool
    upload: UploadLimits


@router.get("/capabilities", response_model=Capabilities)
async def capabilities(settings: Annotated[Settings, Depends(get_settings)]) -> Capabilities:
    return Capabilities(
        llm_configured=settings.llm_configured,
        upload=UploadLimits(
            max_bytes=settings.upload_max_bytes,
            max_rows=settings.dataset_max_rows,
            max_columns=settings.dataset_max_columns,
            formats=SUPPORTED_UPLOAD_FORMATS,
        ),
    )
