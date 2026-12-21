"""Ferramentas do Data Analyst: estatística descritiva e padrões simples.

Todas descrevem os dados; nenhuma tira conclusão de causa e efeito. Uma
correlação alta, por exemplo, só diz que duas colunas sobem e descem juntas.
"""

from __future__ import annotations

from typing import Literal

import pandas as pd
from pydantic import Field

from app.analysis import charts
from app.analysis.results import Fact, ToolResult, table
from app.analysis.tools.base import (
    Agent,
    Params,
    ToolError,
    ToolSpec,
    numeric_columns,
    require_column,
)
from app.schemas.dataset import ColumnKind, DatasetProfile

MAX_COLUMNS = 20  # limite de colunas por tabela, para o resultado caber na tela
MAX_PAIRS = 15
MAX_GROUPS = 20
MAX_PERIODS = 120
MAX_HISTOGRAMS = 4  # um gráfico por coluna; mais que isso polui a tela

NUMERIC = {ColumnKind.NUMERIC}
GROUPABLE = {ColumnKind.CATEGORICAL, ColumnKind.BOOLEAN, ColumnKind.TEXT}


def _check_columns(names: list[str] | None, profile: DatasetProfile) -> str | None:
    for name in names or []:
        if error := require_column(profile, name, NUMERIC):
            return error
    return None


def _pick_numeric(frame: pd.DataFrame, names: list[str] | None) -> tuple[list[str], list[str]]:
    """Colunas numéricas escolhidas (ou todas), respeitando o limite."""
    chosen = names or numeric_columns(frame)
    notes = []
    if len(chosen) > MAX_COLUMNS:
        notes.append(f"Only the first {MAX_COLUMNS} of {len(chosen)} numeric columns were used.")
        chosen = chosen[:MAX_COLUMNS]
    return chosen, notes


# --- Estatística descritiva ------------------------------------------------------


class ColumnsParams(Params):
    columns: list[str] | None = Field(
        default=None, description="Numeric columns to use. Empty means all numeric columns."
    )


def descriptive_statistics(frame: pd.DataFrame, params: ColumnsParams) -> ToolResult:
    columns, notes = _pick_numeric(frame, params.columns)
    if not columns:
        raise ToolError("The dataset has no numeric columns.")
    rows = []
    for name in columns:
        values = frame[name].dropna().astype("float64")
        rows.append(
            {
                "Column": name,
                "Count": len(values),
                "Mean": values.mean(),
                "Std. deviation": values.std(),  # amostral (divide por n - 1)
                "Minimum": values.min(),
                "25th percentile": values.quantile(0.25),
                "Median": values.median(),
                "75th percentile": values.quantile(0.75),
                "Maximum": values.max(),
                # Assimetria: perto de 0 = simétrica; positiva = cauda longa à direita.
                "Skewness": values.skew(),
            }
        )
    if len(columns) > MAX_HISTOGRAMS:
        notes.append(f"Charts show the first {MAX_HISTOGRAMS} columns.")
    return ToolResult(
        facts=[Fact(label="Numeric columns described", value=len(columns))],
        tables=[table("Summary statistics", pd.DataFrame(rows))],
        charts=[
            charts.histogram(f"Distribution of {name}", frame[name], name)
            for name in columns[:MAX_HISTOGRAMS]
        ],
        notes=notes,
    )


# --- Correlação ------------------------------------------------------------------


class CorrelationParams(ColumnsParams):
    method: Literal["pearson", "spearman"] = Field(
        default="pearson",
        description="pearson measures straight-line relations; spearman measures ranked relations.",
    )


def correlation(frame: pd.DataFrame, params: CorrelationParams) -> ToolResult:
    columns, notes = _pick_numeric(frame, params.columns)
    if len(columns) < 2:
        raise ToolError("Correlation needs at least two numeric columns.")
    matrix = frame[columns].astype("float64").corr(method=params.method)

    pairs = []
    for i, first in enumerate(columns):
        for second in columns[i + 1 :]:
            value = matrix.loc[first, second]
            if pd.notna(value):
                both = int(frame[[first, second]].dropna().shape[0])
                pairs.append(
                    {"Column A": first, "Column B": second, "Correlation": value, "Rows used": both}
                )
    if not pairs:
        raise ToolError("No pair of numeric columns has enough values to compare.")

    ranked = pd.DataFrame(pairs)
    ranked = ranked.reindex(ranked["Correlation"].abs().sort_values(ascending=False).index)
    strongest = ranked.iloc[0]
    if len(ranked) > MAX_PAIRS:
        notes.append(f"Showing the {MAX_PAIRS} strongest of {len(ranked)} pairs.")
    return ToolResult(
        facts=[
            Fact(label="Method", value=params.method),
            Fact(label="Pairs compared", value=len(ranked)),
            Fact(
                label="Strongest pair",
                value=f"{strongest['Column A']} and {strongest['Column B']}",
            ),
            Fact(label="Strongest correlation", value=float(strongest["Correlation"])),
        ],
        tables=[table("Correlation between columns", ranked.head(MAX_PAIRS))],
        charts=[charts.heatmap(f"Correlation ({params.method})", matrix.round(4))],
        notes=notes,
    )


# --- Frequência de categorias ----------------------------------------------------


class FrequencyParams(Params):
    column: str = Field(description="Column with categories, e.g. region or product.")
    top: int = Field(default=10, ge=1, le=50, description="How many of the most common values.")


def category_frequencies(frame: pd.DataFrame, params: FrequencyParams) -> ToolResult:
    values = frame[params.column]
    filled = int(values.notna().sum())
    counts = values.value_counts().head(params.top)
    detail = pd.DataFrame(
        {
            "Value": counts.index.astype(str),
            "Rows": counts.to_numpy(),
            "% of filled": (counts.to_numpy() / filled * 100).round(2) if filled else 0.0,
        }
    )
    distinct = int(values.nunique())
    notes = []
    if distinct > params.top:
        notes.append(f"Showing the {params.top} most common of {distinct} distinct values.")
    return ToolResult(
        facts=[
            Fact(label="Column", value=params.column),
            Fact(label="Distinct values", value=distinct),
            Fact(label="Empty cells", value=len(values) - filled),
        ],
        tables=[table(f"Most common values of {params.column}", detail)],
        charts=[
            charts.bar(
                f"Most common values of {params.column}",
                detail["Value"],
                detail["Rows"],
                params.column,
                "Rows",
            )
        ],
        notes=notes,
    )


def _check_frequency(params: FrequencyParams, profile: DatasetProfile) -> str | None:
    return require_column(profile, params.column, GROUPABLE)


# --- Resumo por grupo ------------------------------------------------------------


class GroupParams(Params):
    group_by: str = Field(description="Category column that defines the groups.")
    value: str = Field(description="Numeric column summarized inside each group.")


def group_summary(frame: pd.DataFrame, params: GroupParams) -> ToolResult:
    data = frame[[params.group_by, params.value]].dropna()
    if data.empty:
        raise ToolError(f"No row has both {params.group_by} and {params.value} filled.")
    grouped = data.groupby(params.group_by, observed=True)[params.value].agg(
        ["count", "mean", "median", "sum", "min", "max"]
    )
    grouped = grouped.sort_values("count", ascending=False)
    total_groups = len(grouped)
    detail = grouped.head(MAX_GROUPS).reset_index()
    detail.columns = [params.group_by, "Rows", "Mean", "Median", "Sum", "Minimum", "Maximum"]
    detail[params.group_by] = detail[params.group_by].astype(str)
    highest = grouped["mean"].idxmax()
    notes = []
    if total_groups > MAX_GROUPS:
        notes.append(f"Showing the {MAX_GROUPS} largest of {total_groups} groups.")
    return ToolResult(
        facts=[
            Fact(label="Groups", value=total_groups),
            Fact(label=f"Highest mean {params.value}", value=str(highest)),
        ],
        tables=[table(f"{params.value} by {params.group_by}", detail)],
        charts=[
            charts.bar(
                f"Mean {params.value} by {params.group_by}",
                detail[params.group_by],
                detail["Mean"],
                params.group_by,
                f"Mean {params.value}",
            )
        ],
        notes=notes,
    )


def _check_group(params: GroupParams, profile: DatasetProfile) -> str | None:
    return require_column(profile, params.group_by, GROUPABLE) or require_column(
        profile, params.value, NUMERIC
    )


# --- Evolução no tempo -----------------------------------------------------------

_PERIODS = {"day": "D", "week": "W", "month": "M", "quarter": "Q", "year": "Y"}


class TrendParams(Params):
    date_column: str = Field(description="Date column that defines the time axis.")
    value: str | None = Field(
        default=None, description="Numeric column to aggregate. Empty counts rows instead."
    )
    period: Literal["day", "week", "month", "quarter", "year"] = "month"
    aggregate: Literal["sum", "mean"] = Field(
        default="sum", description="How to combine the values of each period."
    )


def trend_over_time(frame: pd.DataFrame, params: TrendParams) -> ToolResult:
    dates = pd.to_datetime(frame[params.date_column], errors="coerce")
    if params.value is None:
        data = pd.DataFrame({"date": dates, "v": 1}).dropna()
        label = "Rows"
    else:
        data = pd.DataFrame({"date": dates, "v": frame[params.value]}).dropna()
        label = f"{params.aggregate.capitalize()} of {params.value}"
    if data.empty:
        raise ToolError("No row has a usable date and value.")

    periods = data["date"].dt.to_period(_PERIODS[params.period])
    grouped = data.groupby(periods)["v"]
    series = grouped.count() if params.value is None else grouped.agg(params.aggregate)
    counts = grouped.count()
    notes = []
    if len(series) > MAX_PERIODS:
        notes.append(f"Showing the last {MAX_PERIODS} of {len(series)} periods.")
        series, counts = series.tail(MAX_PERIODS), counts.tail(MAX_PERIODS)

    detail = pd.DataFrame(
        {"Period": series.index.astype(str), label: series.to_numpy(), "Rows": counts.to_numpy()}
    )
    first, last = float(series.iloc[0]), float(series.iloc[-1])
    return ToolResult(
        facts=[
            Fact(label="Periods", value=len(series)),
            Fact(label="First period", value=str(series.index[0])),
            Fact(label="Last period", value=str(series.index[-1])),
            Fact(label=f"Change from first to last period ({label})", value=last - first),
        ],
        tables=[table(f"{label} per {params.period}", detail)],
        charts=[
            charts.line(
                f"{label} per {params.period}", detail["Period"], detail[label], "Period", label
            )
        ],
        notes=notes,
    )


def _check_trend(params: TrendParams, profile: DatasetProfile) -> str | None:
    error = require_column(profile, params.date_column, {ColumnKind.DATETIME})
    if error or params.value is None:
        return error
    return require_column(profile, params.value, NUMERIC)


TOOLS = [
    ToolSpec(
        name="descriptive_statistics",
        agent=Agent.DATA_ANALYST,
        title="Summary statistics",
        description="Mean, standard deviation, quartiles, range and skewness of numeric columns.",
        params=ColumnsParams,
        run=descriptive_statistics,
        check=lambda p, profile: _check_columns(p.columns, profile),
    ),
    ToolSpec(
        name="correlation",
        agent=Agent.DATA_ANALYST,
        title="Correlation",
        description="How strongly pairs of numeric columns move together (not cause and effect).",
        params=CorrelationParams,
        run=correlation,
        check=lambda p, profile: _check_columns(p.columns, profile),
    ),
    ToolSpec(
        name="category_frequencies",
        agent=Agent.DATA_ANALYST,
        title="Most common values",
        description="Counts the most common values of one category column.",
        params=FrequencyParams,
        run=category_frequencies,
        check=_check_frequency,
    ),
    ToolSpec(
        name="group_summary",
        agent=Agent.DATA_ANALYST,
        title="Comparison by group",
        description="Count, mean, median, sum and range of a numeric column for each category.",
        params=GroupParams,
        run=group_summary,
        check=_check_group,
    ),
    ToolSpec(
        name="trend_over_time",
        agent=Agent.DATA_ANALYST,
        title="Trend over time",
        description="Sums, averages or counts rows per day, week, month, quarter or year.",
        params=TrendParams,
        run=trend_over_time,
        check=_check_trend,
    ),
]
