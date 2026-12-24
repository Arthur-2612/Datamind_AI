"""Ferramentas do Statistician: testes de hipótese com pressupostos conferidos.

Um teste de hipótese responde "essa diferença (ou relação) poderia ser só
acaso?". O **valor-p** é a chance de ver um resultado tão forte quanto esse
se, na verdade, não houvesse diferença nenhuma. Abaixo de 0,05 (5%),
dizemos que é "estatisticamente significativo".

Duas regras deste arquivo:

1. **O teste é escolhido por regras fixas**, conferindo os pressupostos
   (normalidade, variâncias parecidas, tamanho da amostra). O LLM nunca
   escolhe o teste nem calcula nada.
2. **Valor-p não basta.** Com muitos dados, diferenças minúsculas viram
   "significativas". Por isso todo teste informa também o **tamanho do
   efeito** (o quanto a diferença é grande na prática).
"""

from __future__ import annotations

import math
from typing import Any, Literal

import numpy as np
import pandas as pd
from pydantic import Field
from scipy import stats

from app.analysis import charts
from app.analysis.results import Fact, ToolResult, table
from app.analysis.tools.base import (
    SAMPLE_SEED,
    Agent,
    Params,
    ToolError,
    ToolSpec,
    numeric_columns,
    require_column,
)
from app.schemas.dataset import ColumnKind, DatasetProfile

ALPHA = 0.05  # nível de significância usado em todos os testes
SHAPIRO_MAX = 5_000  # o Shapiro-Wilk fica impreciso acima disso: usamos uma amostra
LARGE_GROUP = 30  # a partir daqui a média é estável mesmo sem normalidade
SMALL_GROUP = 20
MIN_GROUP = 3
MAX_GROUPS = 10
MAX_CATEGORIES = 20
MAX_COLUMNS = 20

NUMERIC = {ColumnKind.NUMERIC}
GROUPABLE = {ColumnKind.CATEGORICAL, ColumnKind.BOOLEAN}

# Limites usuais (Cohen) para dizer se um efeito é pequeno, médio ou grande.
_THRESHOLDS = {
    "Cohen's d": (0.2, 0.5, 0.8),
    "Rank-biserial r": (0.1, 0.3, 0.5),
    "Eta squared": (0.01, 0.06, 0.14),
    "Cramér's V": (0.1, 0.3, 0.5),
    "Correlation": (0.1, 0.3, 0.5),
}


def magnitude(effect: str, value: float) -> str:
    small, medium, large = _THRESHOLDS[effect]
    size = abs(value)
    if size >= large:
        return "large"
    if size >= medium:
        return "medium"
    if size >= small:
        return "small"
    return "negligible"


def shapiro_p(values: pd.Series) -> float | None:
    """Valor-p do teste de normalidade de Shapiro-Wilk (None se não der para testar).

    p > 0,05: nada indica que os dados fogem de uma curva normal.
    """
    values = values.dropna()
    if len(values) < MIN_GROUP or values.nunique() < 2:
        return None
    if len(values) > SHAPIRO_MAX:
        values = values.sample(n=SHAPIRO_MAX, random_state=SAMPLE_SEED)
    return float(stats.shapiro(values).pvalue)


def _looks_normal(values: pd.Series) -> bool:
    p = shapiro_p(values)
    return p is not None and p > ALPHA


def _numbers(result: Any) -> tuple[float, float]:
    """Estatística e valor-p de qualquer teste do SciPy, como números do Python."""
    return float(result.statistic), float(result.pvalue)


def _verdict(p_value: float) -> Fact:
    return Fact(label=f"Significant at {ALPHA:g}", value=bool(p_value < ALPHA))


def _effect_facts(effect: str, value: float) -> list[Fact]:
    return [
        Fact(label=effect, value=value),
        Fact(label="Effect size", value=magnitude(effect, value)),
    ]


# --- Comparar grupos ---------------------------------------------------------------


class CompareGroupsParams(Params):
    group_by: str = Field(description="Category column that defines the groups (2 to 10 groups).")
    value: str = Field(description="Numeric column compared between the groups.")


def compare_groups(frame: pd.DataFrame, params: CompareGroupsParams) -> ToolResult:
    """Compara um valor numérico entre grupos e escolhe o teste certo sozinho.

    - 2 grupos: teste t de Welch (médias) ou Mann-Whitney (postos);
    - 3 ou mais: ANOVA (médias) ou Kruskal-Wallis (postos).
    "Médias" só quando os grupos parecem normais ou são grandes.
    """
    groups, notes = _collect_groups(frame, params)
    values = list(groups.values())
    normal = {name: shapiro_p(v) for name, v in groups.items()}
    # Paramétrico (usa médias) quando cada grupo parece normal ou é grande.
    parametric = all(
        (p is not None and p > ALPHA) or len(groups[name]) >= LARGE_GROUP
        for name, p in normal.items()
    )
    levene = stats.levene(*values, center="median")
    equal_variances = bool(levene.pvalue > ALPHA)
    if len(groups) == 2:
        test = _two_groups(values[0], values[1], parametric)
    else:
        test = _many_groups(values, parametric and equal_variances)
    test_name, statistic, p_value, effect, effect_value = test

    summary = pd.DataFrame(
        {
            params.group_by: list(groups),
            "Count": [len(v) for v in values],
            "Mean": [v.mean() for v in values],
            "Median": [v.median() for v in values],
            "Std. deviation": [v.std() for v in values],
            "Normality p-value": [normal[name] for name in groups],
        }
    )

    notes.append(
        "Means were compared because every group looks normal or has at least 30 values."
        if parametric
        else "Ranks were compared because at least one small group does not look normal."
    )
    if len(groups) > 2:
        notes.append(
            "Group variances look similar (Levene)."
            if equal_variances
            else "Group variances differ (Levene), so a rank-based test was used."
        )
    if any(len(v) < SMALL_GROUP for v in values):
        notes.append(
            f"Some groups have fewer than {SMALL_GROUP} values; the test is less reliable."
        )

    return ToolResult(
        facts=[
            Fact(label="Test", value=test_name),
            Fact(label="Groups", value=len(groups)),
            Fact(label="Statistic", value=statistic),
            Fact(label="p-value", value=p_value),
            _verdict(p_value),
            *_effect_facts(effect, float(effect_value)),
        ],
        tables=[table(f"{params.value} by {params.group_by}", summary)],
        charts=[charts.box(f"{params.value} by {params.group_by}", groups, params.value)],
        notes=notes,
    )


def _collect_groups(
    frame: pd.DataFrame, params: CompareGroupsParams
) -> tuple[dict[str, pd.Series], list[str]]:
    """Os valores de cada grupo (só grupos com valores suficientes) e avisos."""
    data = frame[[params.group_by, params.value]].dropna()
    groups = {
        str(name): part[params.value].astype("float64")
        for name, part in data.groupby(params.group_by, observed=True)
    }
    groups = {name: values for name, values in groups.items() if len(values) >= MIN_GROUP}
    notes: list[str] = []
    if len(groups) > MAX_GROUPS:
        largest = sorted(groups, key=lambda name: len(groups[name]), reverse=True)[:MAX_GROUPS]
        notes.append(f"Only the {MAX_GROUPS} largest of {len(groups)} groups were compared.")
        groups = {name: groups[name] for name in largest}
    if len(groups) < 2:
        raise ToolError(
            f"Need at least two groups with {MIN_GROUP} or more values of {params.value}."
        )
    return groups, notes


# Resultado de um teste: nome, estatística, p-valor, nome do efeito e tamanho do efeito.
_TestResult = tuple[str, float, float, str, float]


def _two_groups(a: pd.Series, b: pd.Series, parametric: bool) -> _TestResult:
    if parametric:
        statistic, p_value = _numbers(stats.ttest_ind(a, b, equal_var=False))
        # Cohen's d: diferença das médias dividida pelo desvio padrão "combinado".
        pooled = math.sqrt(
            ((len(a) - 1) * a.var() + (len(b) - 1) * b.var()) / (len(a) + len(b) - 2)
        )
        d = (a.mean() - b.mean()) / pooled if pooled else 0.0
        return "Welch's t-test", statistic, p_value, "Cohen's d", d
    statistic, p_value = _numbers(stats.mannwhitneyu(a, b, alternative="two-sided"))
    r = 2 * statistic / (len(a) * len(b)) - 1
    return "Mann-Whitney U test", statistic, p_value, "Rank-biserial r", r


def _many_groups(values: list[pd.Series], use_means: bool) -> _TestResult:
    if use_means:
        statistic, p_value = _numbers(stats.f_oneway(*values))
        # Eta²: quanto da variação total é explicado pela diferença entre grupos.
        everything = pd.concat(values)
        between = sum(len(v) * (v.mean() - everything.mean()) ** 2 for v in values)
        total = float(((everything - everything.mean()) ** 2).sum())
        return "One-way ANOVA", statistic, p_value, "Eta squared", between / total if total else 0.0
    statistic, p_value = _numbers(stats.kruskal(*values))
    n, k = sum(len(v) for v in values), len(values)
    eta = max(0.0, (statistic - k + 1) / (n - k))
    return "Kruskal-Wallis test", statistic, p_value, "Eta squared", eta


def _check_compare(params: CompareGroupsParams, profile: DatasetProfile) -> str | None:
    return require_column(profile, params.group_by, GROUPABLE) or require_column(
        profile, params.value, NUMERIC
    )


# --- Associação entre categorias ---------------------------------------------------


class AssociationParams(Params):
    column_a: str = Field(description="First category column.")
    column_b: str = Field(description="Second category column.")


def association_test(frame: pd.DataFrame, params: AssociationParams) -> ToolResult:
    if params.column_a == params.column_b:
        raise ToolError("Choose two different columns.")
    data = frame[[params.column_a, params.column_b]].dropna().astype(str)
    counts = pd.crosstab(data[params.column_a], data[params.column_b])
    if counts.shape[0] < 2 or counts.shape[1] < 2:
        raise ToolError("Each column needs at least two different values.")
    if max(counts.shape) > MAX_CATEGORIES:
        raise ToolError(f"Each column can have at most {MAX_CATEGORIES} different values.")

    # Sem a correção de Yates: quando as contagens são pequenas, usamos o
    # teste exato de Fisher (2x2) ou avisamos, em vez de corrigir o qui-quadrado.
    chi2 = stats.chi2_contingency(counts, correction=False)
    expected = np.asarray(chi2.expected_freq)
    # Regra usual: o qui-quadrado é confiável se ao menos 80% das casas
    # esperam 5 ou mais ocorrências.
    reliable = bool((expected >= 5).mean() >= 0.8)
    notes: list[str] = []
    if counts.shape == (2, 2) and not reliable:
        test_name = "Fisher's exact test"
        p_value = float(stats.fisher_exact(counts.to_numpy()).pvalue)
        statistic = None
        notes.append("Fisher's exact test was used because some expected counts are below 5.")
    else:
        test_name = "Chi-square test of independence"
        p_value = float(chi2.pvalue)
        statistic = float(chi2.statistic)
        if not reliable:
            notes.append(
                "More than 20% of the expected counts are below 5; the test is less reliable."
            )

    n = int(counts.to_numpy().sum())
    smaller = min(counts.shape) - 1
    cramers_v = math.sqrt(float(chi2.statistic) / (n * smaller)) if n and smaller else 0.0

    detail = counts.reset_index().rename(
        columns={params.column_a: f"{params.column_a} \\ {params.column_b}"}
    )
    detail.columns = [str(c) for c in detail.columns]
    return ToolResult(
        facts=[
            Fact(label="Test", value=test_name),
            Fact(label="Rows used", value=n),
            Fact(label="Statistic", value=statistic),
            Fact(label="p-value", value=p_value),
            _verdict(p_value),
            *_effect_facts("Cramér's V", cramers_v),
        ],
        tables=[table(f"Counts of {params.column_a} and {params.column_b}", detail)],
        notes=notes,
    )


def _check_association(params: AssociationParams, profile: DatasetProfile) -> str | None:
    return require_column(profile, params.column_a, GROUPABLE) or require_column(
        profile, params.column_b, GROUPABLE
    )


# --- Correlação com significância --------------------------------------------------


class CorrelationTestParams(Params):
    column_a: str = Field(description="First numeric column.")
    column_b: str = Field(description="Second numeric column.")
    method: Literal["auto", "pearson", "spearman"] = Field(
        default="auto",
        description="auto picks pearson when both columns look normal, spearman otherwise.",
    )


def correlation_test(frame: pd.DataFrame, params: CorrelationTestParams) -> ToolResult:
    if params.column_a == params.column_b:
        raise ToolError("Choose two different columns.")
    data = frame[[params.column_a, params.column_b]].dropna().astype("float64")
    if len(data) < MIN_GROUP:
        raise ToolError(f"Need at least {MIN_GROUP} rows where both columns are filled.")
    a, b = data[params.column_a], data[params.column_b]
    if a.nunique() < 2 or b.nunique() < 2:
        raise ToolError("Both columns need at least two different values.")

    method = params.method
    notes = []
    if method == "auto":
        method = "pearson" if _looks_normal(a) and _looks_normal(b) else "spearman"
        notes.append(
            "Pearson was used because both columns look normal."
            if method == "pearson"
            else "Spearman was used because at least one column does not look normal."
        )
    if method == "pearson":
        r, p_value = _numbers(stats.pearsonr(a, b))
        name = "Pearson correlation"
    else:
        r, p_value = _numbers(stats.spearmanr(a, b))
        name = "Spearman correlation"
    notes.append("A correlation shows that two columns move together; it does not prove cause.")
    return ToolResult(
        facts=[
            Fact(label="Test", value=name),
            Fact(label="Rows used", value=len(data)),
            Fact(label="p-value", value=p_value),
            _verdict(p_value),
            *_effect_facts("Correlation", r),
        ],
        notes=notes,
    )


def _check_correlation_test(params: CorrelationTestParams, profile: DatasetProfile) -> str | None:
    return require_column(profile, params.column_a, NUMERIC) or require_column(
        profile, params.column_b, NUMERIC
    )


# --- Normalidade -------------------------------------------------------------------


class NormalityParams(Params):
    columns: list[str] | None = Field(
        default=None, description="Numeric columns to test. Empty means all numeric columns."
    )


def normality_test(frame: pd.DataFrame, params: NormalityParams) -> ToolResult:
    chosen = params.columns or numeric_columns(frame)
    notes = []
    if len(chosen) > MAX_COLUMNS:
        notes.append(f"Only the first {MAX_COLUMNS} of {len(chosen)} numeric columns were tested.")
        chosen = chosen[:MAX_COLUMNS]
    if not chosen:
        raise ToolError("The dataset has no numeric columns.")
    rows = []
    for name in chosen:
        values = frame[name].dropna().astype("float64")
        p = shapiro_p(values)
        rows.append(
            {
                "Column": name,
                "Count": len(values),
                "Shapiro-Wilk p-value": p,
                "Looks normal": None if p is None else p > ALPHA,
                "Skewness": values.skew(),
                "Excess kurtosis": values.kurt(),
            }
        )
    if any(len(frame[name].dropna()) > SHAPIRO_MAX for name in chosen):
        notes.append(
            f"Columns with more than {SHAPIRO_MAX:,} values were tested on a random sample."
        )
    detail = pd.DataFrame(rows)
    normal = int(detail["Looks normal"].fillna(False).astype(bool).sum())
    return ToolResult(
        facts=[
            Fact(label="Columns tested", value=len(rows)),
            Fact(label="Columns that look normal", value=normal),
        ],
        tables=[table("Normality", detail)],
        notes=notes,
    )


def _check_normality(params: NormalityParams, profile: DatasetProfile) -> str | None:
    for name in params.columns or []:
        if error := require_column(profile, name, NUMERIC):
            return error
    return None


TOOLS = [
    ToolSpec(
        name="normality_test",
        agent=Agent.STATISTICIAN,
        title="Normality",
        description="Shapiro-Wilk normality test, skewness and kurtosis of numeric columns.",
        params=NormalityParams,
        run=normality_test,
        check=_check_normality,
    ),
    ToolSpec(
        name="compare_groups",
        agent=Agent.STATISTICIAN,
        title="Group comparison",
        description=(
            "Tests whether a numeric column differs between the groups of a category column. "
            "Picks t-test, Mann-Whitney, ANOVA or Kruskal-Wallis from the assumptions, and "
            "reports the effect size."
        ),
        params=CompareGroupsParams,
        run=compare_groups,
        check=_check_compare,
    ),
    ToolSpec(
        name="association_test",
        agent=Agent.STATISTICIAN,
        title="Association between categories",
        description="Chi-square (or Fisher) test between two category columns, with Cramér's V.",
        params=AssociationParams,
        run=association_test,
        check=_check_association,
    ),
    ToolSpec(
        name="correlation_test",
        agent=Agent.STATISTICIAN,
        title="Correlation test",
        description=(
            "Correlation between two numeric columns with its p-value (Pearson or Spearman)."
        ),
        params=CorrelationTestParams,
        run=correlation_test,
        check=_check_correlation_test,
    ),
]
