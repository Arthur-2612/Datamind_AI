"""Exportação do relatório: CSV sem fórmulas e PDF sem recursos externos."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest

from app.analysis.report import Highlight, Report
from app.analysis.results import Fact
from app.reports import pdf
from app.reports.csv_export import safe_cell, to_csv
from app.services.reports import file_name


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ('=HYPERLINK("http://x")', '\'=HYPERLINK("http://x")'),
        ("+1", "'+1"),
        ("-2+3", "'-2+3"),
        ("@SUM(A1)", "'@SUM(A1)"),
        ("\tcmd", "'\tcmd"),
        ("North", "North"),
        (-5, -5),  # números continuam números
        (1.5, 1.5),
        (None, None),
    ],
)
def test_safe_cell_neutralizes_formulas(value: object, expected: object) -> None:
    assert safe_cell(value) == expected  # type: ignore[arg-type]


def test_to_csv_escapes_header_and_cells() -> None:
    text = to_csv(["=col", "price"], [["=1+1", 10], [None, -3.5]])
    rows = list(csv.reader(io.StringIO(text)))
    assert rows == [["'=col", "price"], ["'=1+1", "10"], ["", "-3.5"]]


@pytest.mark.parametrize(
    ("value", "text"),
    [
        (1234567, "1,234,567"),
        (1234.5678, "1,234.57"),
        (3.0, "3"),
        (12.5, "12.5"),
        (0.123456, "0.123"),
        (0.00001234, "1.23e-05"),
        (True, "Yes"),
        (None, "—"),
        ("text", "text"),
    ],
)
def test_format_value_matches_the_screen(value: object, text: str) -> None:
    assert pdf.format_value(value) == text  # type: ignore[arg-type]


def test_file_name_keeps_only_safe_characters() -> None:
    assert file_name('vendas.csv "Exploratory"\r\nX-Evil: 1') == "vendas-csv-exploratory-x-evil-1"
    assert file_name("çã ü") == "report"  # nada sobrou: nome padrão


def _document(label: str) -> pdf.ReportDocument:
    task = SimpleNamespace(
        title="Summary statistics",
        agent="data_analyst",
        interpretation=None,
        result={
            "facts": [{"label": label, "value": 3}],
            "tables": [
                {
                    "title": "Rows",
                    "columns": ["n"],
                    "rows": [[i] for i in range(pdf.MAX_PDF_ROWS + 7)],
                }
            ],
            "charts": [
                {
                    "kind": "bar",
                    "title": "Sales by region",
                    "series": [{"name": "s", "x": ["a"], "y": [1]}],
                }
            ],
            "notes": [],
        },
    )
    return pdf.ReportDocument(
        title="Exploratory analysis report",
        project="Vendas",
        dataset="vendas.csv",
        dataset_version=1,
        question=None,
        created_at=datetime(2026, 12, 1, 10, 0, tzinfo=UTC),
        finished_at=None,
        report=Report(
            summary_note="No language model is configured.",
            highlights=[
                Highlight(
                    task="Summary statistics",
                    agent="data_analyst",
                    facts=[Fact(label="Rows", value=6)],
                )
            ],
        ),
        sections=[pdf.section(task)],
    )


def test_html_escapes_dataset_content_and_limits_rows() -> None:
    html = pdf.render_html(_document('<img src="file:///etc/passwd">'))
    assert "<img" not in html
    assert "&lt;img src=&#34;file:///etc/passwd&#34;&gt;" in html
    assert "Showing the first 50 rows; 7 more are in the CSV download." in html
    assert "Charts are available in the web report: Sales by region." in html


def _weasyprint_available() -> bool:
    try:
        import weasyprint  # noqa: F401
    except OSError:  # bibliotecas do sistema (Pango) ausentes
        return False
    return True


@pytest.mark.skipif(not _weasyprint_available(), reason="WeasyPrint needs Pango installed")
def test_render_pdf_produces_a_pdf() -> None:
    content = pdf.render_pdf(_document("Rows"))
    assert content.startswith(b"%PDF")


@pytest.mark.skipif(not _weasyprint_available(), reason="WeasyPrint needs Pango installed")
def test_pdf_never_fetches_external_resources(monkeypatch: pytest.MonkeyPatch) -> None:
    # Mesmo que um <img> chegasse ao HTML, o PDF não poderia ler o arquivo.
    requested: list[str] = []
    original = pdf.render_html

    def with_image(document: pdf.ReportDocument) -> str:
        return original(document).replace(
            "<body>", '<body><img src="file:///etc/hostname"><img src="http://127.0.0.1/x">'
        )

    from weasyprint.urls import URLFetcher

    def spy(self: URLFetcher, url: str, headers: object = None) -> object:
        requested.append(url)
        raise AssertionError("the default fetcher must never run")

    monkeypatch.setattr(pdf, "render_html", with_image)
    monkeypatch.setattr(URLFetcher, "fetch", spy)
    assert pdf.render_pdf(_document("Rows")).startswith(b"%PDF")
    assert requested == []
