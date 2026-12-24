"""Ferramentas do ML Engineer: comparar modelos e encontrar grupos.

**Treinar modelos** (``train_models``) responde: "dá para prever a coluna X a
partir das outras? Qual modelo faz isso melhor?". O caminho é o de sempre em
ciência de dados:

1. descobrir o tipo de problema: **classificação** (prever uma categoria)
   ou **regressão** (prever um número);
2. separar uma parte dos dados para **teste**, que o modelo nunca vê no
   treino (senão ele "decora" as respostas e parece melhor do que é);
3. comparar cada modelo com um **baseline**: um modelo bobo que sempre
   chuta a resposta mais comum (ou a média). Modelo que não ganha do
   baseline não aprendeu nada útil;
4. medir com **validação cruzada** (5 partes): treina em 4 partes, testa na
   5ª, e repete trocando a parte de teste. A média diz o desempenho; o
   desvio diz o quanto ele varia.

**Agrupar** (``clustering``) responde: "existem grupos naturais nas linhas?".
Usa K-Means e escolhe o número de grupos pela **silhueta** (de -1 a 1: quanto
mais alto, mais separados os grupos).

As duas ferramentas são pesadas: rodam em processo separado, com limite de
memória e tempo (``analysis/heavy.py``). Desde a ADR-0018, o modelo
recomendado pelo treino é entregue ao executor, que o grava no registro de
modelos para fazer previsões depois.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from pydantic import Field

from app.analysis import charts
from app.analysis.results import Chart, Fact, Table, ToolResult, table
from app.analysis.tools.base import (
    SAMPLE_SEED,
    Agent,
    Params,
    ToolError,
    ToolSpec,
    numeric_columns,
    require_column,
)
from app.ml.artifacts import InputColumn, Metric, ModelInfo, ModelToSave
from app.schemas.dataset import ColumnKind, DatasetProfile

MIN_ROWS = 30
MIN_CLASS_ROWS = 5  # classes menores que isso não dão para separar treino e teste
MAX_CLASSES = 20
MAX_DISTINCT_FOR_CLASSES = 10  # alvo numérico com poucos valores vira classificação
MAX_CATEGORIES = 20  # por coluna, no one-hot
IDENTIFIER_SHARE = 0.5  # texto com valores quase todos diferentes = identificador
TEST_SHARE = 0.2
FOLDS = 5
TREE_ROWS = 10_000  # cada árvore da Random Forest aprende com até 10 mil linhas
TOP_FEATURES = 10
MAX_COLUMNS = 20
FORM_CATEGORIES = 50  # categorias mostradas como dica no formulário de previsão

# Métricas guardadas com o modelo e o sentido de cada uma (maior é melhor?).
# O desvio da validação cruzada e o tempo de treino não entram: não são qualidade.
METRIC_DIRECTION = {
    "CV F1 (macro)": True,
    "Test F1 (macro)": True,
    "Test accuracy": True,
    "Test balanced accuracy": True,
    "CV RMSE": False,
    "Test RMSE": False,
    "Test MAE": False,
    "Test R²": True,
}

TARGET_KINDS = {ColumnKind.NUMERIC, ColumnKind.CATEGORICAL, ColumnKind.BOOLEAN}
NUMERIC = {ColumnKind.NUMERIC}
DATES = {ColumnKind.DATETIME}


# --- Preparação dos dados -------------------------------------------------------


@dataclass
class Features:
    numeric: list[str]
    categorical: list[str]
    notes: list[str]

    @property
    def all(self) -> list[str]:
        return self.numeric + self.categorical


def choose_features(frame: pd.DataFrame, exclude: set[str]) -> Features:
    """Colunas usadas para prever. Datas e identificadores ficam de fora."""
    numeric: list[str] = []
    categorical: list[str] = []
    skipped: list[str] = []
    for name in frame.columns:
        if name in exclude:
            continue
        column = frame[name]
        if column.nunique() < 2:
            skipped.append(name)  # constante: não ajuda a prever nada
        elif pd.api.types.is_bool_dtype(column):
            categorical.append(name)
        elif pd.api.types.is_numeric_dtype(column):
            numeric.append(name)
        elif pd.api.types.is_datetime64_any_dtype(column):
            skipped.append(name)
        elif column.nunique() > IDENTIFIER_SHARE * column.notna().sum():
            skipped.append(name)  # parece um código ou nome único por linha
        else:
            categorical.append(name)
    notes = []
    if skipped:
        notes.append(
            "Not used to predict (dates, identifiers or constant columns): "
            + ", ".join(skipped)
            + "."
        )
    if not numeric and not categorical:
        raise ToolError("There are no columns left to predict from.")
    return Features(numeric, categorical, notes)


def _preprocessor(features: Features) -> Any:
    """Vazios preenchidos, números na mesma escala, categorias em colunas 0/1."""
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler

    return ColumnTransformer(
        [
            (
                "numbers",
                make_pipeline(SimpleImputer(strategy="median"), StandardScaler()),
                features.numeric,
            ),
            (
                "categories",
                make_pipeline(
                    SimpleImputer(strategy="most_frequent"),
                    OneHotEncoder(
                        handle_unknown="infrequent_if_exist", max_categories=MAX_CATEGORIES
                    ),
                ),
                features.categorical,
            ),
        ]
    )


def problem_type(target: pd.Series) -> str:
    """Número com muitos valores diferentes = regressão; o resto = classificação."""
    if (
        pd.api.types.is_numeric_dtype(target)
        and not pd.api.types.is_bool_dtype(target)
        and target.nunique() > MAX_DISTINCT_FOR_CLASSES
    ):
        return "regression"
    return "classification"


# --- Treinar e comparar ---------------------------------------------------------


class TrainParams(Params):
    target: str = Field(description="Column to predict.")
    date_column: str | None = Field(
        default=None,
        description="Date column for a time-ordered split: train on the past, test on the "
        "most recent rows. Empty means a random split.",
    )


def _candidates(kind: str, rows: int) -> list[tuple[str, Any]]:
    """Modelos comparados, do mais simples (o baseline) ao mais complexo."""
    from sklearn.dummy import DummyClassifier, DummyRegressor
    from sklearn.ensemble import (
        HistGradientBoostingClassifier,
        HistGradientBoostingRegressor,
        RandomForestClassifier,
        RandomForestRegressor,
    )
    from sklearn.linear_model import LinearRegression, LogisticRegression

    # Cada árvore aprende com uma amostra: mantém o treino dentro do tempo limite.
    forest = {
        "n_estimators": 100,
        "min_samples_leaf": 5,
        "max_samples": min(1.0, TREE_ROWS / rows),
        "random_state": SAMPLE_SEED,
    }
    if kind == "classification":
        return [
            ("Baseline (most common class)", DummyClassifier()),
            ("Logistic regression", LogisticRegression(max_iter=1000)),
            ("Random forest", RandomForestClassifier(**forest)),
            ("Gradient boosting", HistGradientBoostingClassifier(random_state=SAMPLE_SEED)),
        ]
    return [
        ("Baseline (mean)", DummyRegressor()),
        ("Linear regression", LinearRegression()),
        ("Random forest", RandomForestRegressor(**forest)),
        ("Gradient boosting", HistGradientBoostingRegressor(random_state=SAMPLE_SEED)),
    ]


def _split(
    frame: pd.DataFrame, target: pd.Series, kind: str, date_column: str | None
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series, Any, str]:
    """Separa treino e teste e escolhe como dividir a validação cruzada."""
    from sklearn.model_selection import KFold, StratifiedKFold, TimeSeriesSplit, train_test_split

    if date_column:
        # Ordem do tempo: treina no passado e testa nos 20% mais recentes.
        order = pd.to_datetime(frame[date_column], errors="coerce").sort_values(na_position="first")
        cut = int(len(order) * (1 - TEST_SHARE))
        train_index, test_index = order.index[:cut], order.index[cut:]
        return (
            frame.loc[train_index],
            frame.loc[test_index],
            target.loc[train_index],
            target.loc[test_index],
            TimeSeriesSplit(n_splits=FOLDS),
            f"Time-ordered split by {date_column}: the most recent 20% of rows are the test set.",
        )
    stratify = target if kind == "classification" else None
    x_train, x_test, y_train, y_test = train_test_split(
        frame, target, test_size=TEST_SHARE, random_state=SAMPLE_SEED, stratify=stratify
    )
    folds = (
        StratifiedKFold(FOLDS, shuffle=True, random_state=SAMPLE_SEED)
        if kind == "classification"
        else KFold(FOLDS, shuffle=True, random_state=SAMPLE_SEED)
    )
    split_note = (
        "Random split keeping the share of each class (stratified): 20% of rows are the test set."
        if kind == "classification"
        else "Random split: 20% of rows are the test set."
    )
    return x_train, x_test, y_train, y_test, folds, split_note


def _test_metrics(kind: str, y_true: pd.Series, y_pred: np.ndarray) -> dict[str, float]:
    from sklearn import metrics

    if kind == "classification":
        return {
            "Test F1 (macro)": metrics.f1_score(y_true, y_pred, average="macro", zero_division=0),
            "Test accuracy": metrics.accuracy_score(y_true, y_pred),
            "Test balanced accuracy": metrics.balanced_accuracy_score(y_true, y_pred),
        }
    return {
        "Test RMSE": metrics.root_mean_squared_error(y_true, y_pred),
        "Test MAE": metrics.mean_absolute_error(y_true, y_pred),
        "Test R²": metrics.r2_score(y_true, y_pred),
    }


def _clean_target(
    frame: pd.DataFrame, target_name: str
) -> tuple[pd.DataFrame, pd.Series, str, list[str]]:
    data = frame[frame[target_name].notna()]
    notes = []
    if len(data) < len(frame):
        notes.append(f"{len(frame) - len(data):,} rows without {target_name} were left out.")
    target = data[target_name]
    kind = problem_type(target)
    if kind == "classification":
        target = target.astype(str)
        counts = target.value_counts()
        rare = counts[counts < MIN_CLASS_ROWS]
        if len(rare):
            data, target = data[~target.isin(rare.index)], target[~target.isin(rare.index)]
            notes.append(
                f"Classes with fewer than {MIN_CLASS_ROWS} rows were left out: "
                + ", ".join(map(str, rare.index[:10]))
                + "."
            )
        classes = target.nunique()
        if classes < 2:
            raise ToolError(f"{target_name} needs at least two classes with enough rows.")
        if classes > MAX_CLASSES:
            raise ToolError(f"{target_name} has {classes} classes; the limit is {MAX_CLASSES}.")
    if len(data) < MIN_ROWS:
        raise ToolError(f"Need at least {MIN_ROWS} rows with {target_name} filled.")
    return data, target, kind, notes


def train_models(frame: pd.DataFrame, params: TrainParams) -> ToolResult:
    """Treina os candidatos, compara e recomenda o melhor (ou nenhum).

    Passos: (1) limpar o alvo e escolher colunas; (2) separar treino e teste;
    (3) treinar e comparar cada candidato; (4) explicar o recomendado e
    prepará-lo para ser salvo.
    """
    data, target, kind, notes = _clean_target(frame, params.target)
    exclude = {params.target} | ({params.date_column} if params.date_column else set())
    features = choose_features(data, exclude)
    notes += features.notes
    split_columns = features.all + ([params.date_column] if params.date_column else [])
    x_train, x_test, y_train, y_test, folds, split_note = _split(
        data[split_columns], target, kind, params.date_column
    )
    # A data só serviu para ordenar; ela não entra no modelo.
    x_train, x_test = x_train[features.all], x_test[features.all]
    notes.append(split_note)
    split = _Split(x_train, x_test, y_train, y_test, folds)

    # Métrica principal. Na classificação, F1 maior é melhor; na regressão,
    # RMSE (erro) menor é melhor. "direction" deixa as duas como "maior = melhor".
    if kind == "classification":
        scoring, metric, direction = "f1_macro", "CV F1 (macro)", 1
    else:
        scoring, metric, direction = "neg_root_mean_squared_error", "CV RMSE", -1

    rows, fitted = _compare(kind, features, split, scoring, metric, direction)
    comparison = pd.DataFrame(rows)
    # "Ganho" sobre o baseline (primeira linha), sempre "maior = melhor".
    gain = direction * (comparison[metric] - comparison[metric].iloc[0])
    comparison["Beats baseline"] = gain > 0
    recommended = recommend(comparison, metric, direction)
    result = ToolResult(
        facts=[
            Fact(label="Problem", value=kind),
            Fact(label="Target", value=params.target),
            Fact(label="Training rows", value=len(x_train)),
            Fact(label="Test rows", value=len(x_test)),
            Fact(label="Columns used", value=len(features.all)),
            Fact(label="Recommended model", value=recommended),
        ],
        tables=[table("Model comparison", comparison)],
        notes=notes,
    )
    if recommended is None:
        result.notes.append(
            "No model beat the baseline: the other columns do not predict the target."
        )
    else:
        result.notes.append(
            "Recommended = best cross-validation score; a simpler model is preferred when it "
            "is within one standard deviation of the best."
        )
        best = rows[list(fitted).index(recommended)]
        result.facts += [Fact(label=label, value=best[label]) for label in _headline(kind)]
        model = fitted[recommended]
        _explain(result, recommended, model, kind, features, split, scoring, params.target)
        # Só existe modelo para salvar quando algum candidato vence o baseline.
        result._model_to_save = ModelToSave(
            model, _model_info(recommended, kind, params.target, features, split, best)
        )
    result.notes.append(f"Random forest trees each learn from up to {TREE_ROWS:,} sampled rows.")
    return result


@dataclass
class _Split:
    """Treino e teste já separados, mais as dobras da validação cruzada."""

    x_train: pd.DataFrame
    x_test: pd.DataFrame
    y_train: pd.Series
    y_test: pd.Series
    folds: Any


def _compare(
    kind: str, features: Features, split: _Split, scoring: str, metric: str, direction: int
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Treina cada candidato: nota na validação cruzada e métricas no teste."""
    from sklearn.model_selection import cross_val_score
    from sklearn.pipeline import make_pipeline

    rows: list[dict[str, Any]] = []
    fitted: dict[str, Any] = {}
    for name, estimator in _candidates(kind, len(split.x_train)):
        pipeline = make_pipeline(_preprocessor(features), estimator)
        started = time.perf_counter()
        # cross_val_score devolve "maior = melhor"; para o RMSE, isso é o RMSE negativo.
        scores = direction * cross_val_score(
            pipeline, split.x_train, split.y_train, cv=split.folds, scoring=scoring
        )
        pipeline.fit(split.x_train, split.y_train)
        seconds = time.perf_counter() - started
        fitted[name] = pipeline
        rows.append(
            {
                "Model": name,
                metric: float(scores.mean()),
                f"{metric} std": float(scores.std()),
                **_test_metrics(kind, split.y_test, pipeline.predict(split.x_test)),
                "Training seconds": round(seconds, 2),
            }
        )
    return rows, fitted


def _explain(
    result: ToolResult,
    name: str,
    model: Any,
    kind: str,
    features: Features,
    split: _Split,
    scoring: str,
    target: str,
) -> None:
    """Acrescenta ao resultado as colunas mais importantes e os gráficos do modelo."""
    from sklearn.inspection import permutation_importance

    importance = permutation_importance(
        model, split.x_test, split.y_test, n_repeats=5, random_state=SAMPLE_SEED, scoring=scoring
    )
    ranking = pd.DataFrame(
        {"Column": features.all, "Importance": importance.importances_mean.round(4)}
    ).sort_values("Importance", ascending=False)
    top = ranking.head(TOP_FEATURES)
    title = f"Most important columns ({name})"
    result.tables.append(table(title, top))
    result.charts.append(
        charts.bar(title, top["Column"], top["Importance"], "Column", "Importance")
    )
    if kind == "regression":
        # Pontos perto da diagonal = previsões perto do valor real.
        predicted = pd.DataFrame(
            {"Actual": split.y_test.to_numpy(), "Predicted": model.predict(split.x_test)}
        )
        chart, sample_note = charts.scatter(
            f"Predicted vs actual {target} (test rows)", predicted, "Actual", "Predicted"
        )
        result.charts.append(chart)
        result.notes += [sample_note] if sample_note else []
    result.notes.append(
        "Importance = how much the test score drops when a column is shuffled "
        "(permutation importance)."
    )
    if kind == "classification":
        result.tables.append(_class_report(split.y_test, model.predict(split.x_test)))


def _model_info(
    name: str, kind: str, target: str, features: Features, split: _Split, best: dict[str, Any]
) -> ModelInfo:
    """O que fica gravado junto do modelo salvo (ADR-0018)."""
    return ModelInfo(
        algorithm=name,
        problem_type="classification" if kind == "classification" else "regression",
        target_column=target,
        features=features.all,
        input_schema=input_schema(split.x_train, features),
        metrics=[
            Metric(name=metric, value=float(best[metric]), higher_is_better=higher)
            for metric, higher in METRIC_DIRECTION.items()
            if metric in best
        ],
        training_rows=len(split.x_train),
        classes=sorted(map(str, split.y_train.unique())) if kind == "classification" else [],
    )


def input_schema(x_train: pd.DataFrame, features: Features) -> list[InputColumn]:
    """As colunas que o modelo espera, com dicas tiradas dos dados de treino."""
    columns = []
    for name in features.numeric:
        values = x_train[name].dropna()
        columns.append(
            InputColumn(
                name=name,
                type="number",
                minimum=float(values.min()) if len(values) else None,
                maximum=float(values.max()) if len(values) else None,
            )
        )
    for name in features.categorical:
        column = x_train[name]
        if pd.api.types.is_bool_dtype(column):
            columns.append(InputColumn(name=name, type="boolean"))
        else:
            counts = column.dropna().astype(str).value_counts()
            columns.append(
                InputColumn(
                    name=name,
                    type="category",
                    categories=list(counts.index[:FORM_CATEGORIES]),
                    all_categories_listed=len(counts) <= FORM_CATEGORIES,
                )
            )
    return columns


def _headline(kind: str) -> list[str]:
    """As métricas de teste que aparecem em destaque."""
    if kind == "classification":
        return ["Test F1 (macro)", "Test accuracy"]
    return ["Test RMSE", "Test R²"]


def recommend(comparison: pd.DataFrame, metric: str, direction: int) -> str | None:
    """O melhor na validação cruzada, ou um modelo mais simples que fique perto dele.

    "Perto" = a diferença cabe dentro de um desvio padrão do melhor: com essa
    variação entre as partes, não dá para dizer que o melhor é melhor de fato.
    As linhas da tabela já estão em ordem de simplicidade.
    """
    winners = comparison[comparison["Beats baseline"]]
    if winners.empty:
        return None
    best = winners.iloc[int(np.argmax(direction * winners[metric].to_numpy()))]
    close = winners[(winners[metric] - best[metric]).abs() <= best[f"{metric} std"]]
    return str(close["Model"].iloc[0])


def _class_report(y_true: pd.Series, y_pred: np.ndarray) -> Table:
    """Precisão, revocação e F1 de cada classe no conjunto de teste."""
    from sklearn.metrics import precision_recall_fscore_support

    labels = sorted(y_true.unique())
    precision, recall, f1, support = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, average=None, zero_division=0
    )
    report = pd.DataFrame(
        {
            "Class": labels,
            "Precision": precision.round(4),
            "Recall": recall.round(4),
            "F1": f1.round(4),
            "Test rows": support,
        }
    )
    return table("Results per class (recommended model)", report)


def _check_train(params: TrainParams, profile: DatasetProfile) -> str | None:
    if error := require_column(profile, params.target, TARGET_KINDS):
        return error
    if params.date_column:
        if params.date_column == params.target:
            return "The date column cannot be the target."
        return require_column(profile, params.date_column, DATES)
    return None


# --- Agrupamento ----------------------------------------------------------------


class ClusterParams(Params):
    columns: list[str] | None = Field(
        default=None, description="Numeric columns to group by. Empty means all numeric columns."
    )
    max_clusters: int = Field(default=8, ge=2, le=12, description="Largest number of groups tried.")


def _cluster_data(frame: pd.DataFrame, params: ClusterParams) -> tuple[pd.DataFrame, list[str]]:
    """As colunas numéricas usadas no agrupamento (as que variam) e avisos."""
    chosen = params.columns or numeric_columns(frame)
    notes = []
    if len(chosen) > MAX_COLUMNS:
        notes.append(f"Only the first {MAX_COLUMNS} of {len(chosen)} numeric columns were used.")
        chosen = chosen[:MAX_COLUMNS]
    data = frame[chosen].astype("float64")
    data = data[[name for name in chosen if data[name].nunique() > 1]]
    if data.empty:
        raise ToolError("There are no numeric columns with at least two different values.")
    if len(data) < MIN_ROWS:
        raise ToolError(f"Need at least {MIN_ROWS} rows to look for groups.")
    return data, notes


def _try_group_counts(
    prepared: np.ndarray, max_groups: int
) -> tuple[list[dict[str, float]], dict[int, np.ndarray]]:
    """Roda o K-Means para cada número de grupos e anota a silhueta de cada um."""
    from sklearn.cluster import KMeans
    from sklearn.metrics import silhouette_score

    tries = []
    labels_by_k = {}
    for k in range(2, max_groups + 1):
        model = KMeans(n_clusters=k, n_init=10, random_state=SAMPLE_SEED)
        labels = model.fit_predict(prepared)
        # A silhueta compara cada linha com todas: usamos até 5.000 delas.
        score = silhouette_score(
            prepared, labels, sample_size=min(5_000, len(prepared)), random_state=SAMPLE_SEED
        )
        tries.append({"Groups": k, "Silhouette": float(score), "Inertia": float(model.inertia_)})
        labels_by_k[k] = labels
    return tries, labels_by_k


def clustering(frame: pd.DataFrame, params: ClusterParams) -> ToolResult:
    """Procura grupos parecidos de linhas com K-Means.

    Testa de 2 até ``max_clusters`` grupos e fica com o número de grupos de
    maior silhueta (o quanto cada linha está perto do seu grupo e longe dos
    outros).
    """
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    data, notes = _cluster_data(frame, params)
    # Mediana nos vazios e mesma escala em todas as colunas, senão a maior manda.
    prepared = make_pipeline(SimpleImputer(strategy="median"), StandardScaler()).fit_transform(data)
    tries, labels_by_k = _try_group_counts(prepared, min(params.max_clusters, len(data) - 1))
    chosen_try = max(tries, key=lambda t: t["Silhouette"])
    k = int(chosen_try["Groups"])
    labels = labels_by_k[k]

    grouped = data.assign(Group=labels + 1).groupby("Group")
    profile = grouped.mean().round(4)
    profile.insert(0, "Rows", grouped.size())
    profile.insert(1, "Rows %", (grouped.size() / len(data) * 100).round(2))
    notes.append(
        "Groups chosen by the highest silhouette (from -1 to 1; higher = better separated)."
    )
    notes.append("Each group is described by the mean of every column.")
    # Gráfico nas duas primeiras colunas, uma cor por grupo.
    plots: list[Chart] = []
    if len(data.columns) >= 2:
        first, second = data.columns[:2]
        chart, sample_note = charts.scatter(
            f"Groups by {first} and {second}",
            data.assign(Group=[f"Group {n}" for n in labels + 1]),
            first,
            second,
            group="Group",
        )
        plots.append(chart)
        notes += [sample_note] if sample_note else []
    if chosen_try["Silhouette"] < 0.25:
        notes.append("The silhouette is below 0.25: the groups are weak and may not be real.")
    return ToolResult(
        facts=[
            Fact(label="Groups found", value=k),
            Fact(label="Silhouette", value=float(chosen_try["Silhouette"])),
            Fact(label="Rows grouped", value=len(data)),
            Fact(label="Columns used", value=len(data.columns)),
        ],
        tables=[
            table("Number of groups tried", pd.DataFrame(tries)),
            table("Groups (mean of each column)", profile.reset_index()),
        ],
        charts=plots,
        notes=notes,
    )


def _check_cluster(params: ClusterParams, profile: DatasetProfile) -> str | None:
    for name in params.columns or []:
        if error := require_column(profile, name, NUMERIC):
            return error
    return None


TOOLS = [
    ToolSpec(
        name="train_models",
        agent=Agent.ML_ENGINEER,
        title="Model comparison",
        description=(
            "Predicts a target column from the other columns. Detects classification or "
            "regression, compares linear, random forest and gradient boosting models against a "
            "baseline with 5-fold cross-validation, and ranks the most important columns."
        ),
        params=TrainParams,
        run=train_models,
        check=_check_train,
        heavy=True,
    ),
    ToolSpec(
        name="clustering",
        agent=Agent.ML_ENGINEER,
        title="Groups of similar rows",
        description="Finds groups of similar rows with K-Means, choosing the number of groups "
        "by the silhouette score.",
        params=ClusterParams,
        run=clustering,
        check=_check_cluster,
        heavy=True,
    ),
]
