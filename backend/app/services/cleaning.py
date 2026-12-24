"""Limpeza de dados: um catálogo fechado de operações (ADR-0020).

A pessoa monta uma **receita**: uma lista ordenada de operações, cada uma com
parâmetros conferidos pelo Pydantic. Este módulo faz duas coisas, sem banco
de dados e sem disco:

1. ``check_recipe`` confere a receita contra as colunas da versão base,
   passo a passo (uma coluna removida no passo 1 não pode ser preenchida no
   passo 2). Devolve a lista de problemas; vazia quer dizer que pode rodar.
2. ``apply_recipe`` aplica as operações num DataFrame e conta o que cada uma
   mudou de fato (linhas removidas, células preenchidas...). Esses números
   são calculados aqui, pelo pandas; nada é estimado.

Nomes de colunas e valores são **dados**: nenhum texto vira código. Não há
``eval``, ``query`` nem expressões livres, de propósito.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated, Any, Literal

import pandas as pd
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.dataset import ColumnKind, DatasetProfile

MAX_OPERATIONS_CEILING = 100
ColumnName = Annotated[str, Field(min_length=1, max_length=255)]
# Colunas de texto no perfil (o pandas guarda as duas como texto).
TEXT_KINDS = {ColumnKind.TEXT, ColumnKind.CATEGORICAL}


class CleaningError(ValueError):
    """Problema ao aplicar a receita. A mensagem é mostrada à pessoa."""


# --- As operações -------------------------------------------------------------------


class _Operation(BaseModel):
    # Campos que não existem são recusados: um erro de digitação não pode
    # virar uma operação diferente da que a pessoa quis.
    model_config = ConfigDict(extra="forbid")


class RemoveDuplicateRows(_Operation):
    """Remove linhas idênticas, mantendo a primeira de cada grupo."""

    operation: Literal["remove_duplicate_rows"]


class RemoveRowsWithEmpty(_Operation):
    """Remove linhas com célula vazia nas colunas indicadas (vazio = todas)."""

    operation: Literal["remove_rows_with_empty"]
    columns: list[ColumnName] = Field(default_factory=list, max_length=1000)


class FillEmpty(_Operation):
    """Preenche as células vazias de uma coluna."""

    operation: Literal["fill_empty"]
    column: ColumnName
    method: Literal["mean", "median", "most_common", "value"]
    # Só com method="value". Precisa caber no tipo da coluna.
    value: str | float | bool | None = None


class RemoveColumns(_Operation):
    operation: Literal["remove_columns"]
    columns: list[ColumnName] = Field(min_length=1, max_length=1000)


class ConvertType(_Operation):
    """Converte a coluna. Valores que não convertem ficam vazios e são contados."""

    operation: Literal["convert_type"]
    column: ColumnName
    to: Literal["number", "date", "text"]


class TrimText(_Operation):
    """Tira espaços do começo e do fim do texto (vazio = todas as colunas de texto)."""

    operation: Literal["trim_text"]
    columns: list[ColumnName] = Field(default_factory=list, max_length=1000)


# O campo "operation" diz qual modelo validar (união discriminada).
Operation = Annotated[
    RemoveDuplicateRows | RemoveRowsWithEmpty | FillEmpty | RemoveColumns | ConvertType | TrimText,
    Field(discriminator="operation"),
]


class Recipe(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Teto fixo só para recusar pedidos enormes cedo; o limite configurável
    # (CLEANING_MAX_OPERATIONS) é conferido em check_recipe.
    operations: list[Operation] = Field(min_length=1, max_length=MAX_OPERATIONS_CEILING)


# --- 1. Conferir a receita ------------------------------------------------------------


def check_recipe(recipe: Recipe, profile: DatasetProfile, max_operations: int) -> list[str]:
    """Problemas da receita contra as colunas da versão base. Vazia = pode rodar.

    As colunas e seus tipos são simulados passo a passo, para cada operação
    ser conferida contra as colunas que existirão naquele ponto.
    """
    if len(recipe.operations) > max_operations:
        return [f"A cleaning can have at most {max_operations} steps."]
    kinds: dict[str, ColumnKind] = {column.name: column.kind for column in profile.columns}
    problems: list[str] = []
    for number, step in enumerate(recipe.operations, start=1):
        problem = _check_step(step, kinds)
        if problem:
            problems.append(f"Step {number} ({step.operation}): {problem}")
    return problems


def _missing(names: list[str], kinds: dict[str, ColumnKind]) -> str | None:
    absent = [name for name in names if name not in kinds]
    if not absent:
        return None
    listed = ", ".join(f"'{name}'" for name in absent)
    return (
        f"column {listed} does not exist at this step."
        if len(absent) == 1
        else (f"columns {listed} do not exist at this step.")
    )


def _check_step(step: Operation, kinds: dict[str, ColumnKind]) -> str | None:
    """Confere um passo e atualiza ``kinds`` com o efeito dele.

    O ``match`` escolhe a conferência pelo tipo da operação: cada tipo tem a
    sua função pequena logo abaixo.
    """
    match step:
        case RemoveDuplicateRows():
            return None  # vale para qualquer tabela
        case RemoveRowsWithEmpty():
            return _missing(step.columns, kinds)
        case FillEmpty():
            return _missing([step.column], kinds) or _check_fill(step, kinds[step.column])
        case RemoveColumns():
            return _check_remove_columns(step, kinds)
        case ConvertType():
            return _check_convert(step, kinds)
        case TrimText():
            return _check_trim(step, kinds)


def _check_remove_columns(step: RemoveColumns, kinds: dict[str, ColumnKind]) -> str | None:
    if problem := _missing(step.columns, kinds):
        return problem
    if set(step.columns) >= set(kinds):
        return "at least one column must remain."
    for name in step.columns:  # os próximos passos não enxergam mais essas colunas
        del kinds[name]
    return None


# Tipo que a coluna passa a ter depois de ConvertType.
_CONVERTED_KIND = {
    "number": ColumnKind.NUMERIC,
    "date": ColumnKind.DATETIME,
    "text": ColumnKind.TEXT,
}


def _check_convert(step: ConvertType, kinds: dict[str, ColumnKind]) -> str | None:
    if problem := _missing([step.column], kinds):
        return problem
    kinds[step.column] = _CONVERTED_KIND[step.to]
    return None


def _check_trim(step: TrimText, kinds: dict[str, ColumnKind]) -> str | None:
    if problem := _missing(step.columns, kinds):
        return problem
    # Sem colunas escolhidas, o passo vale para todas as colunas de texto.
    chosen = step.columns or [name for name, kind in kinds.items() if kind in TEXT_KINDS]
    if not chosen:
        return "there are no text columns to trim."
    not_text = [name for name in chosen if kinds[name] not in TEXT_KINDS]
    if not_text:
        return f"column '{not_text[0]}' is {kinds[not_text[0]].value}, not text."
    return None


def _check_fill(step: FillEmpty, kind: ColumnKind) -> str | None:
    if step.method in ("mean", "median"):
        if kind is not ColumnKind.NUMERIC:
            return f"the {step.method} needs a numeric column; '{step.column}' is {kind.value}."
        return _no_value(step)
    if step.method == "most_common":
        return _no_value(step)
    # method == "value"
    if step.value is None:
        return "choose the value to fill empty cells with."
    return _value_fits(step.value, kind, step.column)


def _no_value(step: FillEmpty) -> str | None:
    if step.value is not None:
        return f"a value is only used with the method 'value', not '{step.method}'."
    return None


def _value_fits(value: str | float | bool, kind: ColumnKind, column: str) -> str | None:
    if kind is ColumnKind.NUMERIC:
        ok = isinstance(value, int | float) and not isinstance(value, bool)
        return None if ok else f"'{column}' is numeric; the value must be a number."
    if kind is ColumnKind.BOOLEAN:
        return None if isinstance(value, bool) else f"'{column}' holds true/false values."
    if kind is ColumnKind.DATETIME:
        if not isinstance(value, str) or pd.isna(pd.to_datetime(value, errors="coerce")):
            return f"'{column}' holds dates; use a date such as 2026-01-31."
        return None
    if not isinstance(value, str) or not value.strip():
        return f"'{column}' holds text; the value must be a non-empty text."
    return None


# --- 2. Aplicar a receita -------------------------------------------------------------


@dataclass
class StepResult:
    """O que uma operação mudou, gravado em ``transformation_metadata``."""

    operation: str
    changes: dict[str, Any]


def apply_recipe(frame: pd.DataFrame, recipe: Recipe) -> tuple[pd.DataFrame, list[StepResult]]:
    """Aplica as operações em ordem. Não altera o DataFrame recebido."""
    results: list[StepResult] = []
    for number, step in enumerate(recipe.operations, start=1):
        try:
            frame, changes = _apply_step(frame, step)
        except CleaningError as exc:
            raise CleaningError(f"Step {number} ({step.operation}): {exc}") from None
        results.append(StepResult(operation=step.operation, changes=changes))
    if frame.empty:
        raise CleaningError("The cleaning would leave no rows; nothing was saved.")
    return frame.reset_index(drop=True), results


def _apply_step(frame: pd.DataFrame, step: Operation) -> tuple[pd.DataFrame, dict[str, Any]]:
    match step:
        case RemoveDuplicateRows():
            kept = frame.drop_duplicates(keep="first")
            return kept, {"rows_removed": len(frame) - len(kept)}
        case RemoveRowsWithEmpty():
            kept = frame.dropna(subset=step.columns or None)
            return kept, {"rows_removed": len(frame) - len(kept)}
        case FillEmpty():
            return _fill(frame, step)
        case RemoveColumns():
            return frame.drop(columns=step.columns), {"columns_removed": list(step.columns)}
        case ConvertType():
            return _convert(frame, step)
        case TrimText():
            return _trim(frame, step)


def _fill(frame: pd.DataFrame, step: FillEmpty) -> tuple[pd.DataFrame, dict[str, Any]]:
    column = frame[step.column]
    empty = int(column.isna().sum())
    if step.method == "value":
        fill: Any = step.value
        if pd.api.types.is_datetime64_any_dtype(column):
            fill = pd.Timestamp(str(step.value))
    else:
        filled = column.dropna()
        if filled.empty:
            raise CleaningError(f"column '{step.column}' has no values to compute the fill.")
        if step.method == "mean":
            fill = float(filled.mean())
        elif step.method == "median":
            fill = float(filled.median())
        else:
            # Empate: fica o primeiro na ordem do pandas (valores ordenados).
            fill = filled.mode().iloc[0]
    result = frame.copy(deep=False)  # copy-on-write: não altera a versão base
    result[step.column] = column.fillna(fill)
    return result, {"column": step.column, "cells_filled": empty, "value": _plain(fill)}


def _convert(frame: pd.DataFrame, step: ConvertType) -> tuple[pd.DataFrame, dict[str, Any]]:
    column = frame[step.column]
    if step.to == "number":
        converted = pd.to_numeric(column, errors="coerce")
    elif step.to == "date":
        # Só datas no formato ISO (2026-01-31): "01/02/2026" poderia ser 1º de
        # fevereiro ou 2 de janeiro, e adivinhar mudaria o dado sem avisar.
        converted = pd.to_datetime(column, errors="coerce", format="ISO8601")
    else:
        converted = column.astype("string")
        if pd.api.types.is_datetime64_any_dtype(column):
            converted = column.dt.strftime("%Y-%m-%d").astype("string")
    emptied = int((column.notna() & converted.isna()).sum())
    result = frame.copy(deep=False)
    result[step.column] = converted
    return result, {"column": step.column, "to": step.to, "values_emptied": emptied}


def _trim(frame: pd.DataFrame, step: TrimText) -> tuple[pd.DataFrame, dict[str, Any]]:
    chosen = step.columns or [
        name for name in frame.columns if pd.api.types.is_string_dtype(frame[name])
    ]
    result = frame.copy(deep=False)
    changed = 0
    for name in chosen:
        column = frame[name].astype("string")
        trimmed = column.str.strip()
        trimmed = trimmed.mask(trimmed == "")  # texto que ficou vazio vira célula vazia
        changed += int((column.fillna("\0") != trimmed.fillna("\0")).sum())
        result[name] = trimmed
    return result, {"columns": list(chosen), "cells_changed": changed}


def _plain(value: Any) -> Any:
    """Valor em formato que o JSON aceita (para guardar e mostrar)."""
    if isinstance(value, pd.Timestamp):
        return value.date().isoformat() if value == value.normalize() else value.isoformat()
    if hasattr(value, "item"):  # tipos do numpy, ex.: numpy.int64
        return value.item()
    return value
