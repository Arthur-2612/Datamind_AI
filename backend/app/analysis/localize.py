"""Traduz resultados e relatórios na hora de responder (ADR-0022).

Os resultados ficam gravados em inglês. Estas funções devolvem **cópias**
traduzidas com o catálogo de ``app.i18n``; o banco nunca muda.

O cuidado principal é não traduzir dados do usuário:

- os nomes das colunas do dataset vão em ``protected`` e nunca mudam;
- um valor só é traduzido onde a própria ferramenta escreve: nos fatos de
  ``TOOL_VALUE_FACTS`` e nas colunas de ``TOOL_VALUE_COLUMNS``;
- nomes de grupos ("Yes", "No") viram títulos em gráficos de caixas e em
  tabelas cruzadas; ali também são dados.
"""

from __future__ import annotations

from collections.abc import Callable, Collection
from typing import TYPE_CHECKING, Any

from app.analysis.report import Report
from app.analysis.results import Table, ToolResult
from app.i18n import PT_EFFECT_SIZES, Locale, localize
from app.schemas.analysis import AnalysisDetail, AnalysisRead

if TYPE_CHECKING:
    from app.models import Analysis

# Colunas de tabela cujas células são escritas pela ferramenta, não vêm dos dados.
TOOL_VALUE_COLUMNS = {"Model", "Severity", "Looks like", "Test"}
# Fatos cujo valor é uma palavra da ferramenta. Nos outros, um texto pode ser um
# dado da pessoa, como a categoria com a maior média.
TOOL_VALUE_FACTS = {"Method", "Problem", "Recommended model", "Strongest pair", "Test"}


def localize_result(
    result: ToolResult, locale: Locale, protected: Collection[str] = ()
) -> ToolResult:
    """Cópia traduzida de um resultado: fatos, tabelas, gráficos e notas."""
    if locale == "en":
        return result
    copy = result.model_copy(deep=True)

    def tr(text: str, *, words: bool = False) -> str:
        return localize(text, locale, protected, words=words)

    for fact in copy.facts:
        if fact.label == "Effect size" and isinstance(fact.value, str):
            fact.value = PT_EFFECT_SIZES.get(fact.value, fact.value)
        elif fact.label in TOOL_VALUE_FACTS and isinstance(fact.value, str):
            fact.value = tr(fact.value, words=True)
        fact.label = tr(fact.label)
    for table in copy.tables:
        _localize_table(table, tr, protected)
    for chart in copy.charts:
        chart.title = tr(chart.title)
        chart.x_label = tr(chart.x_label)
        chart.y_label = tr(chart.y_label)
        # Nas caixas cada série é um grupo dos dados; no mapa de calor, uma coluna.
        if chart.kind not in ("box", "heatmap"):
            for series in chart.series:
                series.name = tr(series.name)
    copy.notes = [tr(note) for note in copy.notes]
    return copy


def _localize_table(table: Table, tr: Callable[..., str], protected: Collection[str]) -> None:
    """Traduz título e cabeçalhos; das células, só as que a ferramenta escreveu."""
    # Uma coluna da pessoa pode se chamar "Model": as células dela são dados.
    tool_columns = [
        i for i, c in enumerate(table.columns) if c in TOOL_VALUE_COLUMNS and c not in protected
    ]
    table.title = tr(table.title)
    # Tabela cruzada ("cliente \ plano"): os cabeçalhos são os valores dos dados.
    if not (table.columns and " \\ " in table.columns[0]):
        table.columns = [tr(column) for column in table.columns]
    for row in table.rows:
        for i in tool_columns:
            if isinstance(row[i], str):
                row[i] = tr(row[i], words=True)


def localize_report(report: Report, locale: Locale, protected: Collection[str] = ()) -> Report:
    if locale == "en":
        return report
    copy = report.model_copy(deep=True)
    for highlight in copy.highlights:
        highlight.task = localize(highlight.task, locale, protected)
        highlight.facts = localize_result(
            ToolResult(facts=highlight.facts), locale, protected
        ).facts
    # Cada problema é "título do passo: motivo"; cada lado se traduz sozinho.
    problems = []
    for problem in copy.problems:
        title, separator, reason = problem.partition(": ")
        if separator:
            problems.append(
                f"{localize(title, locale, protected)}: {localize(reason, locale, protected)}"
            )
        else:
            problems.append(localize(problem, locale, protected))
    copy.problems = problems
    if copy.summary_note:
        copy.summary_note = localize(copy.summary_note, locale, protected)
    return copy


def protected_columns(profile: dict[str, Any] | None) -> set[str]:
    """Os nomes das colunas do dataset, que nunca são traduzidos."""
    if not profile:
        return set()
    return {str(column.get("name")) for column in profile.get("columns", [])}


def localize_analysis[A: AnalysisRead](
    read: A, locale: Locale, protected: Collection[str] = ()
) -> A:
    """Traduz o que o backend escreveu numa análise (e, no detalhe, nos passos)."""
    if locale == "en":
        return read
    read = read.model_copy(deep=True)
    if read.plan_note:
        read.plan_note = localize(read.plan_note, locale, protected)
    if read.error_message:
        read.error_message = localize(read.error_message, locale, protected)
    if isinstance(read, AnalysisDetail):
        if read.report is not None:
            read.report = localize_report(read.report, locale, protected)
        for task in read.tasks:
            task.title = localize(task.title, locale, protected)
            if task.error_message:
                task.error_message = localize(task.error_message, locale, protected)
            if task.result is not None:
                task.result = localize_result(task.result, locale, protected)
    return read


def read_analysis(analysis: Analysis, locale: Locale) -> AnalysisRead:
    """Resumo de uma análise do banco, já no idioma de quem pediu."""
    protected = protected_columns(analysis.dataset_version.profile)
    return localize_analysis(AnalysisRead.model_validate(analysis), locale, protected)
