"""Pré-visualização lendo só os blocos certos do Parquet."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from app.services.datasets import _json_value, _read_rows
from app.services.ingest import ROW_GROUP_SIZE, write_parquet


def test_reads_a_page_that_crosses_row_groups(tmp_path: Path) -> None:
    rows = ROW_GROUP_SIZE * 2 + 500
    path = tmp_path / "v1.parquet"
    write_parquet(pd.DataFrame({"n": range(rows), "dobro": [i * 2 for i in range(rows)]}), path)

    offset = ROW_GROUP_SIZE - 3  # 3 linhas no fim do 1º bloco, 7 no começo do 2º
    page = _read_rows(path, offset=offset, limit=10)

    assert page.total_rows == rows
    assert page.columns == ["n", "dobro"]
    assert [row[0] for row in page.rows] == list(range(offset, offset + 10))
    assert page.rows[0][1] == offset * 2


def test_page_past_the_end_is_empty(tmp_path: Path) -> None:
    path = tmp_path / "v1.parquet"
    write_parquet(pd.DataFrame({"n": [1, 2, 3]}), path)
    assert _read_rows(path, offset=2, limit=10).rows == [[3]]
    assert _read_rows(path, offset=3, limit=10).rows == []


def test_json_values() -> None:
    assert _json_value(float("nan")) is None
    assert _json_value(float("inf")) is None
    assert _json_value(pd.Timestamp("2026-01-31").to_pydatetime()) == "2026-01-31T00:00:00"
    assert _json_value(1.5) == 1.5
