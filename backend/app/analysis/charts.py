"""Atalhos para montar gráficos a partir de dados do pandas.

As ferramentas calculam os números; estas funções só os organizam no formato
``Chart``. Gráficos de dispersão com muitos pontos são amostrados, porque o
navegador fica lento e os pontos se sobrepõem de qualquer jeito.
"""

from __future__ import annotations

from collections.abc import Mapping

import numpy as np
import pandas as pd

from app.analysis.results import Chart, Series, json_value
from app.analysis.tools.base import SAMPLE_SEED

MAX_SCATTER_POINTS = 2_000
HISTOGRAM_BINS = 20


def _values(items: pd.Series | pd.Index | list[object]) -> list[object]:
    return [json_value(v) for v in items]


def histogram(title: str, values: pd.Series, x_label: str) -> Chart:
    """Contagem de valores em 20 faixas iguais. ``x`` é o centro de cada faixa."""
    clean = values.dropna().astype("float64").to_numpy()
    counts, edges = np.histogram(clean, bins=HISTOGRAM_BINS)
    centers = (edges[:-1] + edges[1:]) / 2
    return Chart(
        kind="histogram",
        title=title,
        x_label=x_label,
        y_label="Rows",
        series=[Series(name=x_label, x=_values(list(centers)), y=_values(list(counts)))],
    )


def bar(title: str, labels: pd.Series, values: pd.Series, x_label: str, y_label: str) -> Chart:
    return Chart(
        kind="bar",
        title=title,
        x_label=x_label,
        y_label=y_label,
        series=[Series(name=y_label, x=_values(labels.astype(str)), y=_values(values))],
    )


def line(title: str, labels: pd.Series, values: pd.Series, x_label: str, y_label: str) -> Chart:
    chart = bar(title, labels, values, x_label, y_label)
    return chart.model_copy(update={"kind": "line"})


def heatmap(title: str, matrix: pd.DataFrame) -> Chart:
    """Grade de valores: uma série por linha da tabela."""
    columns = _values(matrix.columns.astype(str))
    return Chart(
        kind="heatmap",
        title=title,
        series=[
            Series(name=str(name), x=columns, y=_values(row)) for name, row in matrix.iterrows()
        ],
    )


def box(title: str, groups: Mapping[str, pd.Series], y_label: str) -> Chart:
    """Uma caixa por grupo: mínimo, quartis, mediana e máximo."""
    series = []
    for name, values in groups.items():
        clean = values.dropna().astype("float64")
        five = [
            clean.min(),
            clean.quantile(0.25),
            clean.median(),
            clean.quantile(0.75),
            clean.max(),
        ]
        series.append(Series(name=name, y=_values(five)))
    return Chart(kind="box", title=title, y_label=y_label, series=series)


def scatter(
    title: str, frame: pd.DataFrame, x: str, y: str, group: str | None = None
) -> tuple[Chart, str | None]:
    """Pontos (x, y), opcionalmente separados por grupo. Devolve também a nota da amostra."""
    data = frame[[x, y] + ([group] if group else [])].dropna()
    note = None
    if len(data) > MAX_SCATTER_POINTS:
        note = (
            f"The chart '{title}' shows a random sample of "
            f"{MAX_SCATTER_POINTS:,} of {len(data):,} points."
        )
        data = data.sample(MAX_SCATTER_POINTS, random_state=SAMPLE_SEED)
    parts = data.groupby(group, sort=True) if group else [(y, data)]
    series = [
        Series(name=str(name), x=_values(part[x]), y=_values(part[y])) for name, part in parts
    ]
    chart = Chart(kind="scatter", title=title, x_label=x, y_label=y, series=series)
    return chart, note
