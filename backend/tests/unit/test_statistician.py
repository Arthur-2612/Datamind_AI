"""Statistician: testes de hipótese conferidos com contas feitas à mão.

Os valores esperados vêm das fórmulas (escritas nos comentários), não de uma
segunda chamada ao SciPy: assim o teste confere que escolhemos e montamos o
teste certo.
"""

from __future__ import annotations

import math

import pandas as pd
import pytest
from scipy.stats import norm

from app.analysis.plan import (
    AnalysisType,
    ExecutionPlan,
    PlanError,
    PlannedTask,
    template_plan,
    validate_plan,
)
from app.analysis.results import ToolResult
from app.analysis.tools.base import ToolError
from app.analysis.tools.statistician import (
    AssociationParams,
    CompareGroupsParams,
    CorrelationTestParams,
    NormalityParams,
    association_test,
    compare_groups,
    correlation_test,
    magnitude,
    normality_test,
)
from app.services.profiling import profile_dataframe


def facts(result: ToolResult) -> dict[str, object]:
    return {fact.label: fact.value for fact in result.facts}


def groups_frame(**groups: list[float]) -> pd.DataFrame:
    rows = [(name, value) for name, values in groups.items() for value in values]
    return pd.DataFrame(rows, columns=["grupo", "valor"])


def test_two_large_groups_use_welch_and_cohens_d() -> None:
    # A = 1..30 e B = 11..40: médias 15,5 e 25,5; variância amostral de cada
    # um = n(n+1)/12 = 77,5.  t = -10 / sqrt(77,5/30 + 77,5/30) = -4,3994
    # d = -10 / sqrt(77,5) = -1,1359 (grande)
    frame = groups_frame(A=list(range(1, 31)), B=list(range(11, 41)))
    result = facts(compare_groups(frame, CompareGroupsParams(group_by="grupo", value="valor")))
    assert result["Test"] == "Welch's t-test"
    assert result["Statistic"] == pytest.approx(-10 / math.sqrt(77.5 / 15), rel=1e-6)
    assert result["Cohen's d"] == pytest.approx(-10 / math.sqrt(77.5), rel=1e-6)
    assert result["Effect size"] == "large"
    assert result["Significant at 0.05"] is True


def test_small_skewed_groups_use_mann_whitney() -> None:
    # Em A, só o 100 passa dos valores de B: U = 5 pares; r = 2*5/(5*5) - 1 = -0,6
    frame = groups_frame(A=[1, 2, 3, 4, 100], B=[5, 6, 7, 8, 9])
    result = compare_groups(frame, CompareGroupsParams(group_by="grupo", value="valor"))
    values = facts(result)
    assert values["Test"] == "Mann-Whitney U test"
    assert values["Statistic"] == 5
    assert values["Rank-biserial r"] == pytest.approx(-0.6)
    assert any("fewer than 20 values" in note for note in result.notes)


def test_three_similar_groups_use_anova_and_eta_squared() -> None:
    # Médias 15,5 / 25,5 / 35,5 e média geral 25,5.
    # Entre grupos: 30 * (10² + 0 + 10²) = 6000; dentro: 3 * 29 * 77,5 = 6742,5
    # eta² = 6000 / 12742,5 = 0,4709 (grande)
    frame = groups_frame(A=list(range(1, 31)), B=list(range(11, 41)), C=list(range(21, 51)))
    values = facts(compare_groups(frame, CompareGroupsParams(group_by="grupo", value="valor")))
    assert values["Test"] == "One-way ANOVA"
    assert values["Eta squared"] == pytest.approx(6000 / 12742.5)
    assert values["Effect size"] == "large"


def test_groups_with_different_spreads_use_kruskal_wallis() -> None:
    base = list(range(1, 31))
    frame = groups_frame(A=base, B=[v * 10 for v in base], C=[v * 30 for v in base])
    result = compare_groups(frame, CompareGroupsParams(group_by="grupo", value="valor"))
    assert facts(result)["Test"] == "Kruskal-Wallis test"
    assert "Group variances differ (Levene), so a rank-based test was used." in result.notes


def test_compare_groups_needs_two_groups() -> None:
    frame = groups_frame(A=[1, 2, 3], B=[4, 5])  # B tem menos de 3 valores
    with pytest.raises(ToolError, match="at least two groups"):
        compare_groups(frame, CompareGroupsParams(group_by="grupo", value="valor"))


def contingency(counts: dict[tuple[str, str], int]) -> pd.DataFrame:
    rows = [pair for pair, n in counts.items() for _ in range(n)]
    return pd.DataFrame(rows, columns=["plano", "cancelou"])


def test_chi_square_and_cramers_v() -> None:
    # Tabela [[30, 10], [10, 30]], n = 80:
    # chi² = n(ad - bc)² / ((a+b)(c+d)(a+c)(b+d)) = 80 * 800² / 40⁴ = 20
    # V = sqrt(20 / (80 * 1)) = 0,5 (grande)
    frame = contingency(
        {("basico", "sim"): 30, ("basico", "nao"): 10, ("pro", "sim"): 10, ("pro", "nao"): 30}
    )
    result = association_test(frame, AssociationParams(column_a="plano", column_b="cancelou"))
    values = facts(result)
    assert values["Test"] == "Chi-square test of independence"
    assert values["Statistic"] == pytest.approx(20)
    assert values["Cramér's V"] == pytest.approx(0.5)
    assert values["Effect size"] == "large"
    assert result.tables[0].rows == [["basico", 10, 30], ["pro", 30, 10]]


def test_small_two_by_two_tables_use_fisher() -> None:
    # Margens 4/4: P(x) = C(4,x) C(4,4-x) / 70 -> 1, 16, 36, 16, 1 (de 70).
    # Observado x = 3; bicaudal = (1 + 16 + 16 + 1) / 70 = 0,4857
    frame = contingency(
        {("basico", "sim"): 3, ("basico", "nao"): 1, ("pro", "sim"): 1, ("pro", "nao"): 3}
    )
    values = facts(
        association_test(frame, AssociationParams(column_a="plano", column_b="cancelou"))
    )
    assert values["Test"] == "Fisher's exact test"
    assert values["p-value"] == pytest.approx(34 / 70)
    assert values["Significant at 0.05"] is False


def test_correlation_test_methods() -> None:
    x = list(range(1, 21))
    frame = pd.DataFrame({"x": x, "linear": [2 * v + 1 for v in x], "curva": [2.0**v for v in x]})

    pearson = facts(
        correlation_test(
            frame, CorrelationTestParams(column_a="x", column_b="linear", method="pearson")
        )
    )
    assert pearson["Correlation"] == pytest.approx(1.0)

    # 2^x cresce sem parar mas não em linha reta: Spearman (ordens) dá 1.
    auto = correlation_test(frame, CorrelationTestParams(column_a="x", column_b="curva"))
    assert facts(auto)["Test"] == "Spearman correlation"
    assert facts(auto)["Correlation"] == pytest.approx(1.0)
    assert "Spearman was used because at least one column does not look normal." in auto.notes


def test_normality_test_tells_normal_from_skewed() -> None:
    # Quantis de uma normal (forma perfeita de sino) contra potências de 2.
    frame = pd.DataFrame(
        {
            "normal": [norm.ppf((i - 0.5) / 50) for i in range(1, 51)],
            "skewed": [2.0**i for i in range(50)],
        }
    )
    result = normality_test(frame, NormalityParams())
    assert facts(result) == {"Columns tested": 2, "Columns that look normal": 1}
    looks_normal = {row[0]: row[3] for row in result.tables[0].rows}
    assert looks_normal == {"normal": True, "skewed": False}


@pytest.mark.parametrize(
    ("effect", "value", "expected"),
    [
        ("Cohen's d", 0.1, "negligible"),
        ("Cohen's d", -0.5, "medium"),
        ("Eta squared", 0.07, "medium"),
        ("Correlation", 0.29, "small"),
    ],
)
def test_effect_size_labels(effect: str, value: float, expected: str) -> None:
    assert magnitude(effect, value) == expected


def test_statistical_template_picks_tests_from_the_columns() -> None:
    frame = pd.DataFrame(
        {
            "regiao": ["Norte", "Sul", "Leste"] * 20,
            "plano": ["basico", "pro"] * 30,
            "preco": [float(i % 17) for i in range(60)],
            "quantidade": [float(i % 7) for i in range(60)],
        }
    )
    profile = profile_dataframe(frame)
    plan = template_plan(AnalysisType.STATISTICAL, profile)
    tools = [task.tool for task in plan.tasks]
    assert tools == [
        "column_overview",
        "missing_values",
        "duplicate_rows",
        "normality_test",
        "compare_groups",
        "compare_groups",
        "association_test",
        "correlation_test",
    ]
    assert len(validate_plan(plan, profile)) == len(tools)


def test_plan_rejects_a_number_column_as_groups() -> None:
    frame = pd.DataFrame({"preco": [1.0, 2.0, 3.0], "nome": ["a", "b", "a"]})
    plan = ExecutionPlan(
        tasks=[
            PlannedTask(
                id="t1",
                title="x",
                tool="compare_groups",
                params={"group_by": "preco", "value": "preco"},
            )
        ]
    )
    with pytest.raises(PlanError, match="Column 'preco' is numeric"):
        validate_plan(plan, profile_dataframe(frame))
