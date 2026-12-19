"""System information the frontend needs to adapt its behavior."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.api.deps import SettingsDep

router = APIRouter(prefix="/system", tags=["system"])

SUPPORTED_UPLOAD_FORMATS = ["csv", "xlsx", "parquet", "json"]


class UploadLimits(BaseModel):
    max_bytes: int
    max_rows: int
    max_columns: int
    formats: list[str]


class AuthCapabilities(BaseModel):
    password_min_length: int
    password_recovery_available: bool


class Capabilities(BaseModel):
    llm_configured: bool
    auth: AuthCapabilities
    upload: UploadLimits


@router.get("/capabilities", response_model=Capabilities)
async def capabilities(request: Request, settings: SettingsDep) -> Capabilities:
    return Capabilities(
        llm_configured=settings.llm_configured,
        auth=AuthCapabilities(
            password_min_length=settings.password_min_length,
            # Recovery needs an e-mail service; production without SMTP has none.
            password_recovery_available=request.app.state.mailer is not None,
        ),
        upload=UploadLimits(
            max_bytes=settings.upload_max_bytes,
            max_rows=settings.dataset_max_rows,
            max_columns=settings.dataset_max_columns,
            formats=SUPPORTED_UPLOAD_FORMATS,
        ),
    )
