"""Formato dos dados de projeto que entram e saem da API.

O Pydantic confere os dados automaticamente: se o nome vier vazio ou grande
demais, a API responde 422 antes mesmo de chegar no nosso código.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _clean_name(value: str) -> str:
    # Remove espaços duplicados e das pontas: "  Vendas   2026 " vira "Vendas 2026".
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("O nome não pode ficar em branco.")
    return cleaned


def _clean_description(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None  # descrição vazia é guardada como "sem descrição"


class ProjectCreate(BaseModel):
    """O que o usuário envia para criar um projeto."""

    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

    _name = field_validator("name")(_clean_name)
    _description = field_validator("description")(_clean_description)


class ProjectUpdate(BaseModel):
    """O que o usuário envia para alterar um projeto. Campos ausentes não mudam."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        return None if value is None else _clean_name(value)

    _description = field_validator("description")(_clean_description)


class ProjectRead(BaseModel):
    """O que a API devolve sobre um projeto."""

    model_config = ConfigDict(from_attributes=True)  # permite criar a partir do modelo do banco

    id: uuid.UUID
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime
