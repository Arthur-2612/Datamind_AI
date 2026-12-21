"""Ferramentas do Data Engineer: qualidade e estrutura dos dados.

Nesta fase elas só **diagnosticam**. Nenhuma altera o dataset; limpezas que
gerem uma nova versão ficam para depois.
"""

from __future__ import annotations

import pandas as pd

from app.analysis.results import Fact, ToolResult, json_value, table
from app.analysis.tools.base import Agent, Params, ToolSpec

EXAMPLES = 5  # quantos exemplos de valores problemáticos mostrar
MAX_REPEATED_ROWS = 10
# Uma coluna de texto "parece número" quando pelo menos 80% dos valores
# preenchidos podem ser lidos como número.
LOOKS_LIKE_SHARE = 0.8


class NoParams(Params):
    """Ferramenta sem parâmetros: analisa a tabela inteira."""


# --- Valores ausentes ----------------------------------------------------------


def missing_values(frame: pd.DataFrame, _: NoParams) -> ToolResult:
    rows = len(frame)
    missing = frame.isna().sum()
    with_missing = missing[missing > 0].sort_values(ascending=False)

    result = ToolResult(
        facts=[
            Fact(label="Rows", value=rows),
            Fact(
                label="Rows with at least one empty cell", value=int(frame.isna().any(axis=1).sum())
            ),
            Fact(label="Empty cells", value=int(missing.sum())),
            Fact(label="Columns with empty cells", value=len(with_missing)),
        ]
    )
    if len(with_missing):
        detail = pd.DataFrame(
            {
                "Column": with_missing.index.astype(str),
                "Empty cells": with_missing.to_numpy(),
                "Empty %": (with_missing.to_numpy() / rows * 100).round(2) if rows else 0.0,
            }
        )
        result.tables.append(table("Empty cells per column", detail))
    return result


# --- Linhas repetidas ----------------------------------------------------------


def duplicate_rows(frame: pd.DataFrame, _: NoParams) -> ToolResult:
    rows = len(frame)
    repeated = int(frame.duplicated().sum())  # cópias além da primeira ocorrência
    result = ToolResult(
        facts=[
            Fact(label="Rows", value=rows),
            Fact(label="Repeated rows", value=repeated),
            Fact(label="Repeated %", value=round(repeated / rows * 100, 2) if rows else 0.0),
        ]
    )
    if repeated:
        # Conta quantas vezes cada linha aparece (dropna=False: vazio também conta).
        counts = frame.value_counts(dropna=False)
        top = counts[counts > 1].head(MAX_REPEATED_ROWS)
        examples = top.index.to_frame(index=False)
        examples["Times"] = top.to_numpy()
        result.tables.append(table("Most repeated rows", examples))
    return result


# --- Tipos inconsistentes --------------------------------------------------------


def _bad_examples(values: pd.Series, parsed: pd.Series) -> str:
    bad = values[parsed.isna()].astype(str).unique()[:EXAMPLES]
    return ", ".join(repr(v) for v in bad)


def type_inconsistencies(frame: pd.DataFrame, _: NoParams) -> ToolResult:
    """Acha colunas de texto que quase sempre têm números ou datas.

    Ex.: uma coluna de preços com "10.5", "12" e "não informado" foi lida como
    texto por causa de poucos valores. Mostramos quais são esses valores.
    """
    findings: list[list[object]] = []
    for name in frame.columns:
        column = frame[name]
        if pd.api.types.is_numeric_dtype(column) or pd.api.types.is_datetime64_any_dtype(column):
            continue
        values = column.dropna().astype(str).str.strip()
        values = values[values != ""]
        if values.empty:
            continue

        as_number = pd.to_numeric(values.str.replace(",", ".", regex=False), errors="coerce")
        as_date = pd.to_datetime(values, errors="coerce", format="ISO8601")
        for kind, parsed in (("number", as_number), ("date", as_date)):
            ok = int(parsed.notna().sum())
            share = ok / len(values)
            if LOOKS_LIKE_SHARE <= share < 1:
                findings.append(
                    [str(name), kind, ok, len(values) - ok, _bad_examples(values, parsed)]
                )
                break

    result = ToolResult(facts=[Fact(label="Columns with mixed types", value=len(findings))])
    if findings:
        detail = pd.DataFrame(
            findings,
            columns=["Column", "Looks like", "Valid values", "Other values", "Examples of others"],
        )
        result.tables.append(table("Text columns that are almost all numbers or dates", detail))
    return result


# --- Estrutura das colunas -------------------------------------------------------


def column_overview(frame: pd.DataFrame, _: NoParams) -> ToolResult:
    rows = len(frame)
    detail = pd.DataFrame(
        {
            "Column": [str(c) for c in frame.columns],
            "Type": [str(frame[c].dtype) for c in frame.columns],
            "Filled": [int(frame[c].notna().sum()) for c in frame.columns],
            "Distinct": [int(frame[c].nunique()) for c in frame.columns],
            "Example": [
                json_value(frame[c].dropna().iloc[0]) if frame[c].notna().any() else None
                for c in frame.columns
            ],
        }
    )
    return ToolResult(
        facts=[Fact(label="Rows", value=rows), Fact(label="Columns", value=frame.shape[1])],
        tables=[table("Columns", detail)],
    )


TOOLS = [
    ToolSpec(
        name="column_overview",
        agent=Agent.DATA_ENGINEER,
        title="Column overview",
        description="Lists every column with its stored type, filled and distinct counts.",
        params=NoParams,
        run=column_overview,
    ),
    ToolSpec(
        name="missing_values",
        agent=Agent.DATA_ENGINEER,
        title="Missing values",
        description="Counts empty cells per column and rows with at least one empty cell.",
        params=NoParams,
        run=missing_values,
    ),
    ToolSpec(
        name="duplicate_rows",
        agent=Agent.DATA_ENGINEER,
        title="Repeated rows",
        description="Counts rows that are exact copies of another row and shows the most repeated.",
        params=NoParams,
        run=duplicate_rows,
    ),
    ToolSpec(
        name="type_inconsistencies",
        agent=Agent.DATA_ENGINEER,
        title="Mixed types",
        description="Finds text columns whose values are almost all numbers or dates.",
        params=NoParams,
        run=type_inconsistencies,
    ),
]
