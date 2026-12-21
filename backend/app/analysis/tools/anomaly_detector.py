"""Ferramentas do Anomaly Detector: linhas com valores fora do comum.

Uma "anomalia" aqui é só uma linha muito diferente das outras. Pode ser um
erro de digitação, uma fraude ou um caso raro e legítimo: a ferramenta aponta,
quem conhece o negócio decide.

Quatro métodos, do mais simples ao mais elaborado:

- **IQR** (uma coluna por vez): fora das "cercas" do boxplot;
- **Z-score robusto** (uma coluna por vez): distância da mediana medida
  pelo MAD, que não se deixa levar pelos próprios valores extremos;
- **Isolation Forest** (várias colunas juntas): linhas que árvores
  aleatórias conseguem isolar com poucos cortes;
- **LOF** (várias colunas juntas): linhas numa região bem menos densa que a
  dos seus vizinhos.

Os dois últimos usam scikit-learn e rodam como ferramentas pesadas (processo
separado, veja ``analysis/heavy.py``).
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from pydantic import Field

from app.analysis import charts
from app.analysis.results import Chart, Fact, Series, Table, ToolResult, json_value, table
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

MAX_COLUMNS = 20
MAX_ROWS_SHOWN = 20  # a tabela mostra as linhas mais estranhas, não todas
MIN_ROWS = 10
# 0,6745 faz o MAD valer, numa curva normal, o mesmo que um desvio padrão.
MAD_SCALE = 0.6745

NUMERIC = {ColumnKind.NUMERIC}


class ColumnsParams(Params):
    columns: list[str] | None = Field(
        default=None, description="Numeric columns to check. Empty means all numeric columns."
    )


def _check_columns(params: ColumnsParams, profile: DatasetProfile) -> str | None:
    for name in params.columns or []:
        if error := require_column(profile, name, NUMERIC):
            return error
    return None


def _numeric_data(frame: pd.DataFrame, names: list[str] | None) -> tuple[pd.DataFrame, list[str]]:
    """Colunas numéricas que variam (uma coluna constante não tem anomalias)."""
    chosen = names or numeric_columns(frame)
    notes = []
    if len(chosen) > MAX_COLUMNS:
        notes.append(f"Only the first {MAX_COLUMNS} of {len(chosen)} numeric columns were used.")
        chosen = chosen[:MAX_COLUMNS]
    data = frame[chosen].astype("float64")
    varying = [name for name in chosen if data[name].nunique() > 1]
    if not varying:
        raise ToolError("There are no numeric columns with at least two different values.")
    if len(data) < MIN_ROWS:
        raise ToolError(f"Need at least {MIN_ROWS} rows to look for anomalies.")
    return data[varying], notes


def robust_z(data: pd.DataFrame) -> pd.DataFrame:
    """Z-score robusto de cada valor: 0,6745 * (valor - mediana) / MAD.

    Se o MAD for zero (mais da metade dos valores iguais), usamos o desvio
    padrão no lugar, para a coluna não "sumir" da explicação.
    """
    median, scale = _robust_scale(data)
    return (data - median) / scale


def _robust_scale(data: pd.DataFrame) -> tuple[pd.Series, pd.Series]:
    """Mediana e escala (MAD ajustado, ou desvio padrão) de cada coluna."""
    median = data.median()
    mad = (data - median).abs().median()
    scale = (mad / MAD_SCALE).where(mad > 0, data.std())
    return median, scale.replace(0, np.nan)


def _robust_z_rows(data: pd.DataFrame, rows: pd.Index) -> pd.DataFrame:
    """Z-score robusto só das linhas pedidas (as que a tabela mostra).

    A mediana e a escala vêm da tabela toda, então o valor é o mesmo de
    ``robust_z``; só não montamos a tabela de z inteira, que com milhões de
    linhas custava mais de 1 GB (docs/development/performance.md).
    """
    median, scale = _robust_scale(data)
    return (data.loc[rows] - median) / scale


def _explain(z: pd.DataFrame, row: int, top: int = 2) -> str:
    """As colunas que mais afastam a linha do normal, ex.: "preco (z = 8.1)"."""
    line = z.loc[row]
    assert isinstance(line, pd.Series)  # um rótulo de linha devolve uma Series
    values = line.dropna()
    strongest = values.abs().sort_values(ascending=False).head(top)
    return ", ".join(f"{name} (z = {values[name]:.1f})" for name in strongest.index)


def _anomaly_table(rows: pd.DataFrame) -> Table:
    """Linhas suspeitas, das mais estranhas para as menos.

    Quem chama já corta em ``MAX_ROWS_SHOWN`` antes de montar ``rows``:
    explicar cada linha é um laço em Python, e com milhões de linhas podem
    ser centenas de milhares de marcadas (55 s medidos em 5 milhões).
    """
    return table("Unusual rows", rows.head(MAX_ROWS_SHOWN))


def _summary_facts(method: str, checked: int, found: int) -> list[Fact]:
    return [
        Fact(label="Method", value=method),
        Fact(label="Rows checked", value=checked),
        Fact(label="Anomalies found", value=found),
        Fact(label="Anomalies %", value=round(found / checked * 100, 2) if checked else 0.0),
    ]


def _shown_note(found: int) -> list[str]:
    if found > MAX_ROWS_SHOWN:
        return [f"Showing the {MAX_ROWS_SHOWN} most unusual of {found} rows."]
    return []


# --- IQR -------------------------------------------------------------------------


def iqr_outliers(frame: pd.DataFrame, params: ColumnsParams) -> ToolResult:
    data, notes = _numeric_data(frame, params.columns)
    q1, q3 = data.quantile(0.25), data.quantile(0.75)
    iqr = q3 - q1
    # Cercas do boxplot: 1,5 IQR além dos quartis. Além de 3 IQR = "extremo".
    lower, upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    # Coluna com IQR zero (metade dos valores iguais) não tem cercas úteis.
    has_fences = iqr > 0
    outside = ((data < lower) | (data > upper)) & has_fences
    if not has_fences.all():
        skipped = ", ".join(data.columns[~has_fences])
        notes.append(f"Skipped {skipped}: at least half of the values are the same.")

    per_column = pd.DataFrame(
        {
            "Column": data.columns,
            "Q1": q1.to_numpy(),
            "Q3": q3.to_numpy(),
            "Lower fence": lower.to_numpy(),
            "Upper fence": upper.to_numpy(),
            "Outliers": outside.sum().to_numpy(),
            "Outliers %": (outside.mean() * 100).round(2).to_numpy(),
        }
    )

    flagged = outside.any(axis=1)
    # Distância até o quartil mais próximo, medida em IQRs (negativa = dentro).
    # Calculada só nas linhas marcadas: na tabela toda seriam várias cópias
    # do tamanho dos dados.
    marked = data[flagged]
    beyond = np.maximum(q1 - marked, marked - q3) / iqr
    worst = beyond.max(axis=1).sort_values(ascending=False)
    shown = worst.head(MAX_ROWS_SHOWN)
    z = _robust_z_rows(data, shown.index)
    detail = pd.DataFrame(
        {
            "Row": [int(i) + 1 for i in shown.index],
            "IQRs beyond the quartile": shown.round(2).to_numpy(),
            "Severity": np.where(shown >= 3, "high", "medium"),
            "Main columns": [_explain(z, int(i)) for i in shown.index],
        }
    )
    notes += _shown_note(len(worst))
    notes.append("High severity = more than 3 IQRs beyond the quartile (an extreme value).")
    return ToolResult(
        facts=_summary_facts("IQR fences", len(data), len(worst)),
        tables=[table("Fences per column", per_column), _anomaly_table(detail)],
        notes=notes,
    )


# --- Z-score robusto ---------------------------------------------------------------


class RobustZParams(ColumnsParams):
    threshold: float = Field(
        default=3.5, ge=2, le=10, description="Robust z-score above which a value is unusual."
    )


def robust_zscore(frame: pd.DataFrame, params: RobustZParams) -> ToolResult:
    data, notes = _numeric_data(frame, params.columns)
    z = robust_z(data)
    strongest = z.abs().max(axis=1)
    flagged = strongest[strongest > params.threshold].sort_values(ascending=False)
    shown = flagged.head(MAX_ROWS_SHOWN)
    detail = pd.DataFrame(
        {
            "Row": [int(i) + 1 for i in shown.index],
            "Largest robust z": shown.round(2).to_numpy(),
            "Severity": np.where(shown >= 2 * params.threshold, "high", "medium"),
            "Main columns": [_explain(z, int(i)) for i in shown.index],
        }
    )
    notes += _shown_note(len(flagged))
    notes.append(
        f"High severity = robust z-score of at least {2 * params.threshold:g} "
        "(twice the threshold)."
    )
    return ToolResult(
        facts=_summary_facts("Robust z-score", len(data), len(flagged)),
        tables=[_anomaly_table(detail)],
        notes=notes,
    )


# --- Métodos com várias colunas (scikit-learn) ------------------------------------


class ModelParams(ColumnsParams):
    expected_share: float = Field(
        default=0.01,
        ge=0.001,
        le=0.2,
        description="Expected share of anomalous rows, e.g. 0.01 for 1%.",
    )


def _prepare(data: pd.DataFrame) -> np.ndarray:
    """Vazios viram a mediana e cada coluna fica na mesma escala (média 0, desvio 1)."""
    filled = data.fillna(data.median())
    scaled = (filled - filled.mean()) / filled.std(ddof=0).replace(0, 1)
    return scaled.to_numpy()


def _model_result(
    method: str, data: pd.DataFrame, scores: np.ndarray, flagged: np.ndarray, notes: list[str]
) -> ToolResult:
    """Monta o resultado comum dos métodos de várias colunas.

    ``scores``: quanto maior, mais estranha a linha. Entre as marcadas, as 10%
    mais estranhas (pelo menos uma) recebem severidade alta.
    """
    marked = pd.Series(scores, index=data.index)[flagged].sort_values(ascending=False)
    high = max(1, int(np.ceil(len(marked) * 0.1))) if len(marked) else 0
    shown = marked.head(MAX_ROWS_SHOWN)
    z = _robust_z_rows(data, shown.index)
    detail = pd.DataFrame(
        {
            "Row": [int(i) + 1 for i in shown.index],
            "Anomaly score": shown.round(4).to_numpy(),
            "Severity": ["high" if rank < high else "medium" for rank in range(len(shown))],
            "Main columns": [_explain(z, int(i)) for i in shown.index],
        }
    )
    notes = [*notes, *_shown_note(len(marked))]
    notes.append("High severity = the 10% most unusual of the flagged rows.")
    notes.append("Empty cells were filled with the column median before the check.")
    plots, chart_note = _flagged_scatter(method, data, flagged)
    notes += [chart_note] if chart_note else []
    return ToolResult(
        facts=[
            *_summary_facts(method, len(data), len(marked)),
            Fact(label="Columns used", value=len(data.columns)),
        ],
        tables=[_anomaly_table(detail)],
        charts=plots,
        notes=notes,
    )


def _flagged_scatter(
    method: str, data: pd.DataFrame, flagged: np.ndarray
) -> tuple[list[Chart], str | None]:
    """Pontos nas duas primeiras colunas, com as linhas marcadas em destaque.

    Só as linhas comuns são amostradas: as marcadas aparecem todas (até o
    limite do gráfico), porque são o motivo do gráfico existir.
    """
    if len(data.columns) < 2:
        return [], None
    x, y = data.columns[:2]
    title = f"Unusual rows by {x} and {y} ({method})"
    chart, note = charts.scatter(title, data[~flagged], x, y)
    unusual = data[flagged].head(charts.MAX_SCATTER_POINTS)
    chart.series[0].name = "Typical rows"
    chart.series.append(
        Series(
            name="Unusual rows",
            x=[json_value(v) for v in unusual[x]],
            y=[json_value(v) for v in unusual[y]],
        )
    )
    return [chart], note


def isolation_forest(frame: pd.DataFrame, params: ModelParams) -> ToolResult:
    from sklearn.ensemble import IsolationForest  # importado só no processo filho

    data, notes = _numeric_data(frame, params.columns)
    model = IsolationForest(
        contamination=params.expected_share, random_state=SAMPLE_SEED, n_estimators=200
    )
    prepared = _prepare(data)
    flagged = model.fit_predict(prepared) == -1
    # score_samples: quanto MENOR, mais estranha; invertemos o sinal.
    scores = -model.score_samples(prepared)
    return _model_result("Isolation Forest", data, scores, flagged, notes)


class LofParams(ModelParams):
    neighbors: int = Field(default=20, ge=5, le=100, description="Neighbours compared per row.")


def local_outlier_factor(frame: pd.DataFrame, params: LofParams) -> ToolResult:
    from sklearn.neighbors import LocalOutlierFactor

    data, notes = _numeric_data(frame, params.columns)
    neighbors = min(params.neighbors, len(data) - 1)
    # "brute" calcula as distâncias com multiplicação de matrizes. Com várias
    # colunas, as árvores do modo padrão ficam lentas: medimos 140 s contra
    # 4,5 s em 100 mil linhas e 13 colunas, com o mesmo resultado
    # (docs/development/performance.md).
    model = LocalOutlierFactor(
        n_neighbors=neighbors, contamination=params.expected_share, algorithm="brute"
    )
    flagged = model.fit_predict(_prepare(data)) == -1
    # negative_outlier_factor_: perto de -1 = normal; bem mais negativo = isolada.
    scores = -model.negative_outlier_factor_
    return _model_result("Local Outlier Factor", data, scores, flagged, notes)


TOOLS = [
    ToolSpec(
        name="iqr_outliers",
        agent=Agent.ANOMALY_DETECTOR,
        title="Outliers (IQR)",
        description="Values outside the boxplot fences (1.5 IQR beyond the quartiles), per column.",
        params=ColumnsParams,
        run=iqr_outliers,
        check=_check_columns,
    ),
    ToolSpec(
        name="robust_zscore",
        agent=Agent.ANOMALY_DETECTOR,
        title="Outliers (robust z-score)",
        description="Values far from the median measured with the MAD, per column.",
        params=RobustZParams,
        run=robust_zscore,
        check=_check_columns,
    ),
    ToolSpec(
        name="isolation_forest",
        agent=Agent.ANOMALY_DETECTOR,
        title="Unusual rows (Isolation Forest)",
        description="Rows that are unusual when all numeric columns are considered together.",
        params=ModelParams,
        run=isolation_forest,
        check=_check_columns,
        heavy=True,
    ),
    ToolSpec(
        name="local_outlier_factor",
        agent=Agent.ANOMALY_DETECTOR,
        title="Unusual rows (LOF)",
        description="Rows in a much less dense region than their nearest neighbours.",
        params=LofParams,
        run=local_outlier_factor,
        check=_check_columns,
        heavy=True,
    ),
]
