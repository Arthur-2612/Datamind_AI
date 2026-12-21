"""Formatos de entrada e saída das conversas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.analysis.plan import AnalysisType


class MessageCreate(BaseModel):
    # O texto vira a pergunta da análise quando há LLM configurado.
    content: str = Field(min_length=1, max_length=1000)
    dataset_id: uuid.UUID
    analysis_type: AnalysisType
    target_column: str | None = Field(default=None, max_length=255)

    @field_validator("content")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a message.")
        return value

    @field_validator("target_column")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    content: str
    dataset_id: uuid.UUID | None
    analysis_id: uuid.UUID | None
    created_at: datetime


class ConversationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationRead):
    messages: list[MessageRead]
