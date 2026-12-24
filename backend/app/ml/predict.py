"""Previsões com um modelo registrado (ADR-0018, item 7).

Antes de abrir o modelo, cada valor recebido é conferido contra o
``input_schema`` gravado no treino:

- toda coluna usada no treino precisa existir (as extras são ignoradas, com aviso);
- coluna numérica só aceita número; coluna sim/não só aceita sim/não;
- vazio conta como valor ausente, que o pipeline preenche como fez no treino.

Os valores do formulário chegam como JSON; os do CSV chegam sempre como
texto. Os dois caminhos passam pela mesma função ``_convert``.
"""

from __future__ import annotations

import io
import math
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from app.analysis.results import json_value
from app.ml.artifacts import InputColumn

MAX_PROBLEMS = 20  # mensagens de erro devolvidas de uma vez (o lote pode ter milhares)
TRUE_WORDS = {"true", "yes", "1"}
FALSE_WORDS = {"false", "no", "0"}


class InvalidInputError(Exception):
    """Os valores não combinam com o que o modelo espera."""

    def __init__(self, problems: list[str]) -> None:
        self.problems = problems[:MAX_PROBLEMS]
        super().__init__("; ".join(self.problems))


@dataclass
class Prepared:
    """Linhas prontas para o modelo, mais os avisos para a pessoa."""

    frame: pd.DataFrame
    warnings: list[str] = field(default_factory=list)


def _blank(value: Any) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def _convert(column: InputColumn, value: Any) -> Any:
    """Converte um valor para o tipo da coluna. Erro de tipo vira ``ValueError``."""
    if _blank(value):
        return np.nan  # ausente: o imputer do pipeline preenche
    if column.type == "number":
        return _to_number(value)
    if column.type == "boolean":
        return _to_boolean(value)
    if isinstance(value, dict | list):
        raise ValueError("is not a single value")
    return str(value)  # categoria ou texto


def _to_number(value: Any) -> float:
    if isinstance(value, bool):  # em Python, True também é um int
        raise ValueError("is not a number")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError("is not a number") from None
    if not math.isfinite(number):  # recusa infinito e NaN escritos como texto
        raise ValueError("is not a finite number")
    return number


def _to_boolean(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    word = str(value).strip().lower()
    if word in TRUE_WORDS:
        return True
    if word in FALSE_WORDS:
        return False
    raise ValueError("is not true or false")


def _unseen(column: InputColumn, values: Iterable[Any]) -> list[str]:
    """Categorias que o modelo nunca viu (só dá para saber com a lista completa)."""
    if column.type != "category" or not column.all_categories_listed:
        return []
    known = set(column.categories)
    return sorted({v for v in values if isinstance(v, str) and v not in known})


def _prepare(
    schema: list[InputColumn], rows: list[Mapping[str, Any]], names: list[str], *, file: bool
) -> Prepared:
    """Confere e converte as linhas. ``names`` = colunas que chegaram.

    ``file`` diz se as linhas vieram de um CSV: aí cada erro diz a linha.
    Três passos: (1) faltou coluna? (2) converter cada valor; (3) avisos.
    """
    expected = [c.name for c in schema]
    missing = [name for name in expected if name not in names]
    if missing:
        raise InvalidInputError([f"Missing column: {name}." for name in missing])
    converted = _convert_rows(schema, rows, file=file)
    warnings = _warnings(schema, converted, extra=[n for n in names if n not in expected])
    return Prepared(frame=_to_frame(schema, converted), warnings=warnings)


def _convert_rows(
    schema: list[InputColumn], rows: list[Mapping[str, Any]], *, file: bool
) -> dict[str, list[Any]]:
    """Valores convertidos, coluna por coluna. Junta todos os erros antes de recusar."""
    problems: list[str] = []
    converted: dict[str, list[Any]] = {column.name: [] for column in schema}
    for position, row in enumerate(rows, start=1):
        for column in schema:
            raw = row.get(column.name)
            try:
                converted[column.name].append(_convert(column, raw))
            except ValueError as exc:
                where = f"Row {position}, " if file else ""
                problems.append(f"{where}{column.name}: {str(raw)[:40]!r} {exc}.")
    if problems:
        raise InvalidInputError(problems)
    return converted


def _warnings(
    schema: list[InputColumn], converted: dict[str, list[Any]], extra: list[str]
) -> list[str]:
    """Avisos que não impedem a previsão: colunas a mais e categorias novas."""
    warnings = []
    if extra:
        warnings.append("Ignored columns the model does not use: " + ", ".join(extra[:20]) + ".")
    for column in schema:
        unseen = _unseen(column, converted[column.name])
        if unseen:
            warnings.append(
                f"{column.name}: the model never saw {', '.join(map(repr, unseen[:5]))}"
                + (" and others" if len(unseen) > 5 else "")
                + " in training, so they count as an unknown category."
            )
    return warnings


def _to_frame(schema: list[InputColumn], converted: dict[str, list[Any]]) -> pd.DataFrame:
    # Tipo "object": cada coluna guarda o valor já convertido, como no treino.
    frame = pd.DataFrame(
        {name: pd.Series(values, dtype=object) for name, values in converted.items()}
    )
    for column in schema:
        if column.type == "number":
            frame[column.name] = frame[column.name].astype(float)
    return frame


def prepare_record(schema: list[InputColumn], values: Mapping[str, Any]) -> Prepared:
    """Um registro vindo do formulário."""
    return _prepare(schema, [values], list(values), file=False)


def read_batch(
    schema: list[InputColumn], content: bytes, max_rows: int
) -> tuple[pd.DataFrame, Prepared]:
    """O CSV enviado: devolve a tabela original (texto) e as linhas preparadas."""
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InvalidInputError(["The file must be a CSV saved as UTF-8."]) from None
    try:
        # Tudo como texto e nada vira "NaN" sozinho: a conversão é nossa.
        original = pd.read_csv(io.StringIO(text), dtype=str, keep_default_na=False)
    except (pd.errors.ParserError, pd.errors.EmptyDataError):
        raise InvalidInputError(
            ["The file could not be read as a CSV with a header row."]
        ) from None
    if original.empty:
        raise InvalidInputError(["The file has no rows to predict."])
    if len(original) > max_rows:
        raise InvalidInputError(
            [f"The file has {len(original):,} rows; the limit is {max_rows:,}."]
        )
    original.columns = [str(name) for name in original.columns]
    names = list(original.columns)
    rows: list[Mapping[str, Any]] = [
        dict(zip(names, values, strict=True)) for values in original.itertuples(index=False)
    ]
    return original, _prepare(schema, rows, names, file=True)


@dataclass
class Prediction:
    value: Any
    # Classificação: probabilidade de cada classe, da maior para a menor.
    probabilities: list[tuple[str, float]]


def predict(pipeline: Any, frame: pd.DataFrame) -> list[Prediction]:
    """Roda o modelo. Os números vêm do scikit-learn, sem nenhum ajuste."""
    values = pipeline.predict(frame)
    probabilities: list[list[tuple[str, float]]] = [[] for _ in values]
    if hasattr(pipeline, "predict_proba"):
        classes = [str(c) for c in pipeline.classes_]
        for row, chances in enumerate(pipeline.predict_proba(frame)):
            pairs = sorted(zip(classes, map(float, chances), strict=True), key=lambda p: -p[1])
            probabilities[row] = pairs
    return [
        Prediction(value=json_value(value), probabilities=probabilities[row])
        for row, value in enumerate(values)
    ]
