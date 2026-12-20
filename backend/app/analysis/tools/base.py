"""Peças comuns a todas as ferramentas."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

import pandas as pd
from pydantic import BaseModel, ConfigDict

from app.analysis.results import ToolResult
from app.schemas.dataset import ColumnKind, DatasetProfile


class Agent(StrEnum):
    """Os especialistas. Cada ferramenta pertence a um deles."""

    DATA_ENGINEER = "data_engineer"  # qualidade e estrutura dos dados
    DATA_ANALYST = "data_analyst"  # estatística descritiva e padrões
    STATISTICIAN = "statistician"  # testes de hipótese e tamanho de efeito
    ANOMALY_DETECTOR = "anomaly_detector"  # linhas fora do comum
    ML_ENGINEER = "ml_engineer"  # modelos preditivos e agrupamentos


class ToolError(Exception):
    """Erro com mensagem que pode ser mostrada ao usuário."""


class Params(BaseModel):
    """Base dos parâmetros: campos desconhecidos são recusados."""

    model_config = ConfigDict(extra="forbid")


@dataclass(frozen=True)
class ToolSpec:
    name: str
    agent: Agent
    title: str  # nome curto para a tela, ex.: "Missing values"
    description: str  # o que faz; também é lido pelo LLM para planejar
    params: type[Params]
    run: Callable[[pd.DataFrame, Any], ToolResult]
    # Confere os parâmetros contra as colunas do dataset. Devolve um erro ou None.
    check: Callable[[Any, DatasetProfile], str | None] | None = None
    # Pesada = roda num processo separado, com limite de memória e de tempo
    # (veja analysis/heavy.py). Use para treino de modelos e afins.
    heavy: bool = False


SAMPLE_SEED = 42  # semente fixa: a mesma análise sorteia sempre as mesmas linhas


def sample_rows(frame: pd.DataFrame, max_rows: int) -> tuple[pd.DataFrame, str | None]:
    """Amostra aleatória de até ``max_rows`` linhas, com uma nota quando corta."""
    if len(frame) <= max_rows:
        return frame, None
    sample = frame.sample(n=max_rows, random_state=SAMPLE_SEED).sort_index()
    note = f"Used a random sample of {max_rows:,} of {len(frame):,} rows."
    return sample, note


def column_kinds(profile: DatasetProfile) -> dict[str, ColumnKind]:
    return {column.name: column.kind for column in profile.columns}


def require_column(
    profile: DatasetProfile, name: str, kinds: set[ColumnKind] | None = None
) -> str | None:
    """Erro se a coluna não existe ou não é de um dos tipos aceitos."""
    known = column_kinds(profile)
    if name not in known:
        return f"Column '{name}' does not exist."
    if kinds is not None and known[name] not in kinds:
        accepted = ", ".join(sorted(k.value for k in kinds))
        return f"Column '{name}' is {known[name].value}; expected {accepted}."
    return None


def numeric_columns(frame: pd.DataFrame) -> list[str]:
    """Colunas numéricas de verdade (verdadeiro/falso fica de fora)."""
    return [
        str(name)
        for name in frame.columns
        if pd.api.types.is_numeric_dtype(frame[name])
        and not pd.api.types.is_bool_dtype(frame[name])
    ]
