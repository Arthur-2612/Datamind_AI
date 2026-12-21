"""Leitura de arquivos: cada formato, encodings, delimitadores e limites."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pandas as pd
import pytest

from app.schemas.dataset import FileFormat
from app.services.ingest import (
    IngestError,
    Limits,
    check_signature,
    ingest_file,
    normalize_column_names,
    read_table,
)

LIMITS = Limits(max_rows=1_000, max_columns=50)


def test_reads_brazilian_excel_csv(tmp_path: Path) -> None:
    # Ponto e vírgula, vírgula decimal e Latin-1: o "CSV do Excel brasileiro".
    path = tmp_path / "vendas.csv"
    path.write_bytes("produto;preço\nCafé;10,5\nPão;2,25\n".encode("latin-1"))

    frame = read_table(path, FileFormat.CSV, LIMITS)

    assert list(frame.columns) == ["produto", "preço"]
    assert frame["produto"].tolist() == ["Café", "Pão"]
    assert frame["preço"].tolist() == [10.5, 2.25]


def test_reads_utf8_csv_with_bom(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_bytes("\ufeffnome,idade\nAna,30\n".encode())
    frame = read_table(path, FileFormat.CSV, LIMITS)
    assert list(frame.columns) == ["nome", "idade"]  # sem o BOM no primeiro nome


def test_reads_xlsx_first_sheet(tmp_path: Path) -> None:
    path = tmp_path / "a.xlsx"
    pd.DataFrame({"x": [1, 2, 3]}).to_excel(path, index=False)
    assert read_table(path, FileFormat.XLSX, LIMITS)["x"].tolist() == [1, 2, 3]


def test_reads_parquet(tmp_path: Path) -> None:
    path = tmp_path / "a.parquet"
    pd.DataFrame({"x": [1.5, None]}).to_parquet(path)
    assert read_table(path, FileFormat.PARQUET, LIMITS)["x"].isna().tolist() == [False, True]


@pytest.mark.parametrize(
    "content",
    ['[{"a": 1, "b": "x"}, {"a": 2, "b": "y"}]', '{"a": 1, "b": "x"}\n{"a": 2, "b": "y"}\n'],
    ids=["array", "json-lines"],
)
def test_reads_json_records_and_lines(tmp_path: Path, content: str) -> None:
    path = tmp_path / "a.json"
    path.write_text(content)
    frame = read_table(path, FileFormat.JSON, LIMITS)
    assert frame["a"].tolist() == [1, 2]


@pytest.mark.parametrize("content", [json.dumps([1, 2, 3]), '"apenas texto"'])
def test_rejects_json_that_is_not_a_table(tmp_path: Path, content: str) -> None:
    path = tmp_path / "a.json"
    path.write_text(content)
    with pytest.raises(IngestError, match="list of objects"):
        read_table(path, FileFormat.JSON, LIMITS)


def test_enforces_row_and_column_limits(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_text("x,y,z\n" + "1,2,3\n" * 6)
    with pytest.raises(IngestError, match="row limit"):
        read_table(path, FileFormat.CSV, Limits(max_rows=5, max_columns=10))
    with pytest.raises(IngestError, match="column limit"):
        read_table(path, FileFormat.CSV, Limits(max_rows=10, max_columns=2))


def test_rejects_empty_file(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_text("x,y\n")
    with pytest.raises(IngestError, match="no data rows"):
        read_table(path, FileFormat.CSV, LIMITS)


def test_normalizes_column_names() -> None:
    assert normalize_column_names(["id", " ", "id", "  Valor   Total "]) == [
        "id",
        "column_2",
        "id_2",
        "Valor Total",
    ]


def test_ingest_writes_parquet_and_detects_iso_dates(tmp_path: Path) -> None:
    source = tmp_path / "a.csv"
    source.write_text("dia,obs\n2026-01-31,ok\n2026-02-01,\n")
    target = tmp_path / "out" / "v1.parquet"

    result = ingest_file(source, FileFormat.CSV, target, LIMITS)

    stored = pd.read_parquet(target)
    assert result.row_count == 2
    assert result.column_count == 2
    assert pd.api.types.is_datetime64_any_dtype(stored["dia"])
    assert stored["obs"].isna().tolist() == [False, True]


def test_signature_check_rejects_renamed_and_macro_files(tmp_path: Path) -> None:
    fake = tmp_path / "fake.xlsx"
    fake.write_text("nome,idade\n")
    with pytest.raises(IngestError, match="not a valid"):
        check_signature(fake, FileFormat.XLSX)

    macro = tmp_path / "macro.xlsx"
    with zipfile.ZipFile(macro, "w") as archive:
        archive.writestr("xl/workbook.xml", "<workbook/>")
        archive.writestr("xl/vbaProject.bin", b"\x00")
    with pytest.raises(IngestError, match="macros"):
        check_signature(macro, FileFormat.XLSX)

    binary = tmp_path / "bin.csv"
    binary.write_bytes(b"\x00\x01\x02")
    with pytest.raises(IngestError, match="text CSV"):
        check_signature(binary, FileFormat.CSV)


def test_signature_check_rejects_zip_bombs(tmp_path: Path) -> None:
    # 5 MB de zeros comprimem para poucos KB: o arquivo enviado é pequeno,
    # mas descompactado passa do limite.
    bomb = tmp_path / "bomb.xlsx"
    with zipfile.ZipFile(bomb, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/workbook.xml", "<workbook/>")
        archive.writestr("xl/worksheets/sheet1.xml", b"0" * 5 * 1024 * 1024)
    assert bomb.stat().st_size < 100 * 1024

    with pytest.raises(IngestError, match="too large once unpacked"):
        check_signature(bomb, FileFormat.XLSX, max_unpacked_bytes=1024 * 1024)
    check_signature(bomb, FileFormat.XLSX, max_unpacked_bytes=10 * 1024 * 1024)
