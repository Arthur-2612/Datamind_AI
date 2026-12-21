"""Relatório da análise em PDF: Jinja2 monta o HTML e o WeasyPrint o imprime.

Tudo que vem do dataset é texto não confiável (nomes de colunas, valores):
- o Jinja2 roda com *autoescape*, então ``<script>`` aparece como texto;
- o WeasyPrint recebe um ``url_fetcher`` que recusa qualquer endereço, então o
  PDF nunca lê arquivos do servidor nem acessa a rede (nem com ``<img src>``).
O estilo fica embutido no template; nenhum arquivo externo é necessário.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.analysis.report import Report
from app.analysis.results import JsonValue, Table, ToolResult

MAX_PDF_ROWS = 50  # linhas por tabela no PDF; a tabela inteira sai no CSV

TYPE_LABEL = {
    "data_quality": "Data quality",
    "exploratory": "Exploratory analysis",
    "statistical": "Statistical analysis",
    "anomaly_detection": "Anomaly detection",
    "machine_learning": "Machine learning",
}
AGENT_LABEL = {
    "data_engineer": "Data engineer",
    "data_analyst": "Data analyst",
    "statistician": "Statistician",
    "anomaly_detector": "Anomaly detector",
    "ml_engineer": "ML engineer",
}

_TEMPLATES = Environment(
    loader=FileSystemLoader(Path(__file__).parent / "templates"),
    autoescape=select_autoescape(["html"]),
    trim_blocks=True,
    lstrip_blocks=True,
)


def format_value(value: JsonValue) -> str:
    """Mesmo formato da tela (``frontend/src/lib/format.ts``): só arredonda para ler."""
    if value is None:
        return "—"
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, int):
        return f"{value:,}"
    if isinstance(value, float):
        if not math.isfinite(value):
            return "—"
        if value != 0 and abs(value) < 0.0001:
            return f"{value:.2e}"
        if value != 0 and abs(value) < 1:
            return f"{value:.3g}"
        # Até 2 casas, sem zeros sobrando: 12.50 -> "12.5", 3.00 -> "3".
        return f"{value:,.2f}".rstrip("0").rstrip(".")
    return str(value)


@dataclass
class PdfTable:
    title: str
    columns: list[str]
    rows: list[list[str]]
    hidden_rows: int  # linhas que ficaram de fora do PDF


@dataclass
class PdfSection:
    """Um passo concluído da análise, pronto para o template."""

    title: str
    agent: str
    interpretation: str | None
    facts: list[tuple[str, str]]
    notes: list[str]
    tables: list[PdfTable]
    chart_titles: list[str]


@dataclass
class ReportDocument:
    title: str
    project: str
    dataset: str
    dataset_version: int
    question: str | None
    created_at: datetime
    finished_at: datetime | None
    report: Report
    sections: list[PdfSection] = field(default_factory=list)


def pdf_table(table: Table) -> PdfTable:
    shown = table.rows[:MAX_PDF_ROWS]
    return PdfTable(
        title=table.title,
        columns=table.columns,
        rows=[[format_value(v) for v in row] for row in shown],
        hidden_rows=len(table.rows) - len(shown),
    )


def section(task: Any) -> PdfSection:
    """Converte uma tarefa concluída (com ``result``) numa seção do PDF."""
    result = ToolResult.model_validate(task.result)
    return PdfSection(
        title=task.title,
        agent=AGENT_LABEL.get(task.agent, task.agent),
        interpretation=task.interpretation,
        facts=[(f.label, format_value(f.value)) for f in result.facts],
        notes=result.notes,
        tables=[pdf_table(t) for t in result.tables],
        chart_titles=[c.title for c in result.charts],
    )


def render_html(document: ReportDocument) -> str:
    return _TEMPLATES.get_template("report.html").render(
        doc=document, format_value=format_value, max_rows=MAX_PDF_ROWS
    )


def render_pdf(document: ReportDocument) -> bytes:
    # Import tardio: o WeasyPrint carrega bibliotecas do sistema (Pango), o que
    # só precisa acontecer quando alguém baixa um PDF.
    from weasyprint import HTML
    from weasyprint.urls import URLFetcher, URLFetchingError

    class NoExternalResources(URLFetcher):  # type: ignore[misc]
        """Recusa todo recurso externo: arquivo local, rede ou ``data:``."""

        def fetch(self, url: str, headers: Any = None) -> Any:  # noqa: ARG002
            raise URLFetchingError(f"External resources are not allowed: {url[:80]}")

    pdf = HTML(string=render_html(document), url_fetcher=NoExternalResources()).write_pdf()
    assert pdf is not None  # sem "target", write_pdf devolve os bytes
    return bytes(pdf)
