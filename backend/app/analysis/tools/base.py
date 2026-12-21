"""Peças comuns a todas as ferramentas."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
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


def read_sample(path: Path, max_rows: int) -> tuple[pd.DataFrame, str | None]:
    """Lê do Parquet uma amostra aleatória de até ``max_rows`` linhas.

    Lemos um grupo de linhas (row group) por vez e guardamos só as sorteadas,
    em vez de carregar a tabela inteira e depois sortear: com 5 milhões de
    linhas, o pico caiu de 2.057 MB para 192 MB no mesmo tempo
    (docs/development/performance.md). O índice da amostra é a posição
    original da linha, para que "linha 42" continue sendo a linha 42 do dataset.
    """
    parquet = pq.ParquetFile(path)
    total = parquet.metadata.num_rows
    if total <= max_rows:
        return parquet.read().to_pandas(), None
    # Semente fixa e posições em ordem: sempre as mesmas linhas, na ordem original.
    wanted = np.sort(np.random.default_rng(SAMPLE_SEED).choice(total, max_rows, replace=False))
    parts, start = [], 0
    for group in range(parquet.num_row_groups):
        size = parquet.metadata.row_group(group).num_rows
        low, high = np.searchsorted(wanted, [start, start + size])
        if high > low:
            parts.append(parquet.read_row_group(group).take(wanted[low:high] - start))
        start += size
    sample = pa.concat_tables(parts).to_pandas()
    sample.index = pd.Index(wanted)
    note = f"Used a random sample of {max_rows:,} of {total:,} rows."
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
