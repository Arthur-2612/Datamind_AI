"""Catálogo de traduções do backend (ADR-0022).

O teste principal roda o plano padrão de cada tipo de análise num dataset de
exemplo e confere que toda frase escrita pelas ferramentas tem tradução.
Assim, uma ferramenta nova com texto sem tradução quebra o teste.
"""

from __future__ import annotations

import re

import numpy as np
import pandas as pd
import pytest

from app.analysis.agents import REPORT_INSTRUCTION, in_language
from app.analysis.localize import localize_report, localize_result
from app.analysis.plan import AnalysisType, template_plan
from app.analysis.report import Highlight, Report, english_numbers, unsupported_numbers
from app.analysis.results import Chart, Fact, Series, Table, ToolResult
from app.analysis.tools import TOOLS, ToolError
from app.analysis.tools.statistician import magnitude
from app.i18n import PT, PT_WORDS, localize, pick_locale
from app.reports.pdf import format_value
from app.services.profiling import profile_dataframe

# Texto que é igual nas duas línguas: nomes técnicos e siglas.
SAME_IN_BOTH = {
    "Isolation Forest",
    "Local Outlier Factor",
    "Gradient boosting",
    "Dataset",
    "F1",
    "Q1",
    "Q3",
}


def test_pick_locale_prefers_the_saved_choice() -> None:
    assert pick_locale("en", "pt-BR,pt;q=0.9") == "en"
    assert pick_locale(None, "pt-BR,pt;q=0.9") == "pt"
    assert pick_locale("xx", "fr-FR") == "en"
    assert pick_locale(None, None) == "en"


def test_every_translation_keeps_the_placeholders() -> None:
    marker = re.compile(r"\{(\w+)\}")
    for english, portuguese in {**PT, **PT_WORDS}.items():
        assert portuguese.strip(), english
        assert sorted(marker.findall(english)) == sorted(marker.findall(portuguese)), english


def test_localize_fills_templates_and_formats_numbers() -> None:
    assert localize("Rows", "pt") == "Linhas"
    assert localize("Rows", "en") == "Rows"
    assert (
        localize("Showing the 20 strongest of 1,234 pairs.", "pt")
        == "Mostrando os 20 pares mais fortes de 1.234."
    )
    assert localize("Significant at 0.05", "pt") == "Significativo a 0,05"
    # O modelo mais específico ganha do genérico "{a} and {b}".
    assert localize("Correlation of preco and receita", "pt") == "Correlação entre preco e receita"
    # Uma parte variável pode ser outra frase do catálogo.
    assert localize("Too many requests. Try again in 45 seconds.", "pt") == (
        "Pedidos demais. Tente de novo em 45 segundos."
    )
    # Fora do catálogo: fica como está.
    assert localize("Something new", "pt") == "Something new"


def test_user_data_is_never_translated() -> None:
    # Uma coluna chamada "Rows" continua "Rows", também dentro de uma frase.
    assert localize("Rows", "pt", protected={"Rows"}) == "Rows"
    assert localize("Distribution of Rows", "pt", protected={"Rows"}) == "Distribuição de Rows"
    # Palavras soltas ("high") só mudam onde se sabe que vieram de uma ferramenta.
    assert localize("high", "pt") == "high"
    assert localize("high", "pt", words=True) == "alta"


def test_localize_result_keeps_data_cells() -> None:
    result = ToolResult(
        facts=[Fact(label="Rows", value=3), Fact(label="Recommended model", value="Random forest")],
        tables=[
            Table(
                title="Unusual rows",
                columns=["Row", "Severity", "Rows"],
                rows=[[1, "high", "high"]],
            )
        ],
        charts=[
            Chart(
                kind="bar",
                title="Distribution of Rows",
                x_label="Rows",
                y_label="Rows",
                series=[Series(name="Rows", x=["a"], y=[1])],
            )
        ],
        notes=["Random split: 20% of rows are the test set."],
    )
    pt = localize_result(result, "pt", protected={"Rows"})
    assert [f.label for f in pt.facts] == ["Rows", "Modelo recomendado"]
    assert pt.facts[1].value == "Floresta aleatória"
    # Só a coluna escrita pela ferramenta ("Severity") tem o valor traduzido.
    assert pt.tables[0].columns == ["Linha", "Gravidade", "Rows"]
    assert pt.tables[0].rows == [[1, "alta", "high"]]
    assert pt.charts[0].title == "Distribuição de Rows"
    assert pt.notes == ["Divisão aleatória: 20% das linhas são o conjunto de teste."]
    # O original não muda: a tradução é uma cópia.
    assert result.facts[1].value == "Random forest"


@pytest.mark.parametrize(
    ("d", "expected"),
    [(0.1, "desprezível"), (0.3, "pequeno"), (0.6, "médio"), (0.9, "grande")],
)
def test_effect_sizes_are_translated(d: float, expected: str) -> None:
    result = ToolResult(facts=[Fact(label="Effect size", value=magnitude("Cohen's d", d))])
    fact = localize_result(result, "pt").facts[0]
    assert (fact.label, fact.value) == ("Tamanho do efeito", expected)


def test_categories_that_are_also_catalog_words_stay_as_typed() -> None:
    # "Yes", "medium", "Test"... aqui são dados da pessoa, não palavras das ferramentas.
    frame = pd.DataFrame(
        {
            "cliente": ["Yes", "No"] * 60,
            "Model": ["Test", "medium", "large"] * 40,
            "receita": [float(n % 17 + 40 * (n % 3 == 1)) for n in range(120)],
        }
    )
    protected = set(frame.columns)

    def run(tool: str, **params: str) -> ToolResult:
        spec = TOOLS[tool]
        return localize_result(spec.run(frame, spec.params(**params)), "pt", protected)

    summary = run("group_summary", group_by="Model", value="receita")
    assert summary.facts[1] == Fact(label="Maior média de receita", value="medium")
    assert {row[0] for row in summary.tables[0].rows} == {"Test", "medium", "large"}

    boxes = run("compare_groups", group_by="cliente", value="receita").charts[0]
    assert {series.name for series in boxes.series} == {"Yes", "No"}

    crossed = run("association_test", column_a="Model", column_b="cliente").tables[0]
    assert crossed.title == "Contagens de Model e cliente"
    assert crossed.columns == ["Model \\ cliente", "No", "Yes"]

    note = "Classes with fewer than 5 rows were left out: No."
    assert localize(note, "pt") == "Classes com menos de 5 linhas ficaram de fora: No."


def test_localize_report_translates_both_sides_of_a_problem() -> None:
    report = Report(
        highlights=[Highlight(task="Missing values", agent="data_engineer", facts=[])],
        problems=["Normality: Need at least 20 rows to look for anomalies."],
        summary_note="No language model is configured, so there is no written summary.",
    )
    pt = localize_report(report, "pt")
    assert pt.highlights[0].task == "Valores ausentes"
    assert pt.problems == [
        "Normalidade: São precisas pelo menos 20 linhas para procurar anomalias."
    ]
    assert pt.summary_note.startswith("Nenhum modelo de linguagem")


def test_pdf_numbers_follow_the_language() -> None:
    assert format_value(1234.5, "pt") == "1.234,5"
    assert format_value(1234.5) == "1,234.5"
    assert format_value(True, "pt") == "Sim"


def test_every_tool_title_and_description_is_translated() -> None:
    for spec in TOOLS.values():
        assert spec.title in PT, spec.title
        assert spec.description in PT, spec.description


@pytest.fixture(scope="module")
def sample() -> pd.DataFrame:
    """Dados com todo tipo de coluna, grandes o bastante para todas as ferramentas."""
    rng = np.random.default_rng(7)
    rows = 240
    region = rng.choice(["Norte", "Sul", "Leste"], rows)
    price = rng.normal(100, 15, rows).round(2)
    price[:3] = [400.0, 5.0, 390.0]  # alguns valores fora do comum
    return pd.DataFrame(
        {
            "regiao": region,
            "canal": rng.choice(["loja", "site"], rows),
            "preco": price,
            "quantidade": rng.integers(1, 20, rows),
            "receita": (price * rng.integers(1, 20, rows)).round(2),
            "data": pd.date_range("2025-01-01", periods=rows, freq="D"),
            "codigo_texto": [str(n) if n % 9 else "x" for n in range(rows)],
        }
    )


@pytest.mark.parametrize("analysis_type", list(AnalysisType))
def test_every_text_written_by_the_standard_plans_is_translated(
    sample: pd.DataFrame, analysis_type: AnalysisType
) -> None:
    profile = profile_dataframe(sample)
    protected = {column.name for column in profile.columns}
    plan = template_plan(analysis_type, profile, target="regiao")
    missing: set[str] = set()

    # Valores dos dados que viram cabeçalho (tabela cruzada: "loja", "site").
    values = {str(v) for column in ("regiao", "canal") for v in sample[column].unique()}

    def check(text: str) -> None:
        if not text or text in protected or text in SAME_IN_BOTH or text in values:
            return
        if " \\ " in text:  # "regiao \\ canal": só nomes de colunas
            return
        if localize(text, "pt", protected) == text:
            missing.add(text)

    for task in plan.tasks:
        check(task.title)
        spec = TOOLS[task.tool]
        try:
            result = spec.run(sample, spec.params(**task.params))
        except ToolError as exc:
            check(str(exc))
            continue
        for fact in result.facts:
            check(fact.label)
        for table in result.tables:
            check(table.title)
            for column in table.columns:
                check(column)
        for chart in result.charts:
            check(chart.title)
            check(chart.x_label)
            check(chart.y_label)
        for note in result.notes:
            check(note)
    assert not missing, sorted(missing)


def test_numbers_written_in_portuguese_are_checked_like_english() -> None:
    known = [0.4512, 1234.5]
    assert english_numbers("A correlação é 0,45 e a soma 1.234,5.") == (
        "A correlação é 0.45 e a soma 1,234.5."
    )
    assert unsupported_numbers("A correlação é 0,45 e a soma é 1.234,5.", known, "pt") == []
    # Um número inventado continua recusado em português.
    assert unsupported_numbers("A média é 98,7.", known, "pt") == ["98.7"]


def test_instructions_ask_for_the_chosen_language() -> None:
    assert "in English" in in_language(REPORT_INSTRUCTION, "en")
    portuguese = in_language(REPORT_INSTRUCTION, "pt")
    assert "Brazilian Portuguese" in portuguese
    assert "{language}" not in portuguese
