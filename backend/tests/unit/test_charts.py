"""Gráficos: o formato é validado e os números vêm das próprias ferramentas."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from pydantic import ValidationError

from app.analysis import charts
from app.analysis.results import Chart, Series
from app.analysis.tools.data_analyst import (
    CorrelationParams,
    FrequencyParams,
    category_frequencies,
    correlation,
)
from app.analysis.tools.ml_engineer import ClusterParams, clustering
from app.analysis.tools.statistician import CompareGroupsParams, compare_groups


def test_series_must_have_matching_x_and_y() -> None:
    with pytest.raises(ValidationError, match="2 x and 1 y"):
        Chart(kind="bar", title="t", series=[Series(name="s", x=["a", "b"], y=[1])])
    with pytest.raises(ValidationError, match="five numbers"):
        Chart(kind="box", title="t", series=[Series(name="s", y=[1, 2, 3])])


def test_histogram_counts_every_value() -> None:
    chart = charts.histogram("h", pd.Series([1.0, 2.0, None, 3.0, 4.0]), "x")
    assert len(chart.series[0].x) == charts.HISTOGRAM_BINS
    assert sum(int(str(v)) for v in chart.series[0].y) == 4  # o vazio fica de fora
    # Centro da primeira faixa: de 1 a 4 em 20 faixas de 0,15 -> 1,075.
    assert chart.series[0].x[0] == pytest.approx(1.075)


def test_box_uses_the_five_numbers() -> None:
    chart = charts.box("b", {"g": pd.Series([1.0, 2.0, 3.0, 4.0, 5.0])}, "v")
    assert chart.series[0].y == [1.0, 2.0, 3.0, 4.0, 5.0]


def test_scatter_samples_large_data() -> None:
    frame = pd.DataFrame({"a": np.arange(5_000), "b": np.arange(5_000)})
    chart, note = charts.scatter("s", frame, "a", "b")
    assert len(chart.series[0].x) == charts.MAX_SCATTER_POINTS
    assert note is not None
    assert "2,000 of 5,000" in note
    small, no_note = charts.scatter("s", frame.head(10), "a", "b")
    assert len(small.series[0].x) == 10
    assert no_note is None


def test_tools_return_charts_with_their_numbers() -> None:
    frame = pd.DataFrame(
        {"x": [1.0, 2, 3, 4, 5, 6], "y": [2.0, 4, 6, 8, 10, 12], "g": list("aabbbb")}
    )
    heat = correlation(frame, CorrelationParams()).charts[0]
    assert heat.kind == "heatmap"
    assert [s.name for s in heat.series] == ["x", "y"]
    assert heat.series[0].y == [1.0, 1.0]

    bars = category_frequencies(frame, FrequencyParams(column="g")).charts[0]
    assert bars.series[0].x == ["b", "a"]
    assert bars.series[0].y == [4, 2]


def test_compare_groups_draws_one_box_per_group() -> None:
    frame = pd.DataFrame({"g": ["a"] * 10 + ["b"] * 10, "v": list(range(20))})
    chart = compare_groups(frame, CompareGroupsParams(group_by="g", value="v")).charts[0]
    assert chart.kind == "box"
    assert [s.name for s in chart.series] == ["a", "b"]
    assert chart.series[1].y[0] == 10.0


def test_clustering_colors_points_by_group() -> None:
    rng = np.random.default_rng(0)
    points = np.vstack([rng.normal(c, 0.3, size=(20, 2)) for c in (0, 10)])
    chart = clustering(pd.DataFrame(points, columns=["a", "b"]), ClusterParams()).charts[0]
    assert chart.kind == "scatter"
    assert sorted(len(s.x) for s in chart.series) == [20, 20]
