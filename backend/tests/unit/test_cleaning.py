"""Limpeza de dados (ADR-0020): cada operação com valores conferidos à mão."""

from __future__ import annotations

from typing import Any

import pandas as pd
import pytest
from pydantic import ValidationError

from app.services.cleaning import CleaningError, Recipe, apply_recipe, check_recipe
from app.services.profiling import profile_dataframe

MAX = 20


def recipe(*operations: dict[str, Any]) -> Recipe:
    return Recipe.model_validate({"operations": list(operations)})


@pytest.fixture
def sales() -> pd.DataFrame:
    # preco: 10, 20, vazio, 40, 20 -> média de 10, 20, 40, 20 = 22,5; mediana 20.
    # A linha 5 repete a linha 2.
    return pd.DataFrame(
        {
            "produto": pd.array(["  Cafe", "Pao ", "Leite", "Bolo", "Pao "], dtype="string"),
            "preco": [10.0, 20.0, None, 40.0, 20.0],
            "quantidade": pd.array(["3", "2", "x", None, "2"], dtype="string"),
        }
    )


def run(frame: pd.DataFrame, *operations: dict[str, Any]) -> tuple[pd.DataFrame, list[Any]]:
    steps = recipe(*operations)
    assert check_recipe(steps, profile_dataframe(frame), MAX) == []
    return apply_recipe(frame, steps)


# --- Cada operação ---------------------------------------------------------------------


def test_remove_duplicate_rows_keeps_the_first(sales: pd.DataFrame) -> None:
    cleaned, [result] = run(sales, {"operation": "remove_duplicate_rows"})
    assert len(cleaned) == 4
    assert cleaned["produto"].tolist() == ["  Cafe", "Pao ", "Leite", "Bolo"]
    assert result.changes == {"rows_removed": 1}


def test_remove_rows_with_empty_in_chosen_or_all_columns(sales: pd.DataFrame) -> None:
    cleaned, [result] = run(sales, {"operation": "remove_rows_with_empty", "columns": ["preco"]})
    assert result.changes == {"rows_removed": 1}
    assert "Leite" not in cleaned["produto"].tolist()

    everywhere, [result] = run(sales, {"operation": "remove_rows_with_empty"})
    assert result.changes == {"rows_removed": 2}  # Leite (preco) e Bolo (quantidade)
    assert everywhere.index.tolist() == [0, 1, 2]  # índice refeito


@pytest.mark.parametrize(
    ("method", "expected"),
    [("mean", 22.5), ("median", 20.0), ("most_common", 20.0)],
)
def test_fill_empty_with_a_computed_value(
    sales: pd.DataFrame, method: str, expected: float
) -> None:
    cleaned, [result] = run(sales, {"operation": "fill_empty", "column": "preco", "method": method})
    assert cleaned.loc[2, "preco"] == pytest.approx(expected)
    assert result.changes == {"column": "preco", "cells_filled": 1, "value": expected}


def test_fill_empty_with_a_given_value(sales: pd.DataFrame) -> None:
    cleaned, [result] = run(
        sales, {"operation": "fill_empty", "column": "preco", "method": "value", "value": 0}
    )
    assert cleaned["preco"].tolist() == [10.0, 20.0, 0.0, 40.0, 20.0]
    assert result.changes["cells_filled"] == 1


def test_the_base_frame_is_never_changed(sales: pd.DataFrame) -> None:
    before = sales.copy()
    run(
        sales,
        {"operation": "fill_empty", "column": "preco", "method": "mean"},
        {"operation": "trim_text"},
        {"operation": "convert_type", "column": "quantidade", "to": "number"},
    )
    pd.testing.assert_frame_equal(sales, before)


def test_remove_columns(sales: pd.DataFrame) -> None:
    cleaned, [result] = run(sales, {"operation": "remove_columns", "columns": ["quantidade"]})
    assert cleaned.columns.tolist() == ["produto", "preco"]
    assert result.changes == {"columns_removed": ["quantidade"]}


def test_convert_type_counts_the_values_that_did_not_convert(sales: pd.DataFrame) -> None:
    cleaned, [result] = run(
        sales, {"operation": "convert_type", "column": "quantidade", "to": "number"}
    )
    assert pd.api.types.is_numeric_dtype(cleaned["quantidade"])
    assert cleaned["quantidade"].tolist()[:2] == [3.0, 2.0]
    assert cleaned["quantidade"].isna().tolist() == [False, False, True, True, False]
    # "x" não é número e ficou vazio; o vazio que já existia não conta.
    assert result.changes == {"column": "quantidade", "to": "number", "values_emptied": 1}


def test_convert_to_date_only_accepts_iso_dates() -> None:
    frame = pd.DataFrame({"dia": pd.array(["2026-01-31", "01/02/2026", None], dtype="string")})
    cleaned, [result] = run(frame, {"operation": "convert_type", "column": "dia", "to": "date"})
    assert cleaned.loc[0, "dia"] == pd.Timestamp("2026-01-31")
    assert pd.isna(cleaned.loc[1, "dia"])  # ambígua: não adivinhamos
    assert result.changes["values_emptied"] == 1


def test_trim_text_and_turn_blank_text_into_empty_cells() -> None:
    frame = pd.DataFrame({"nome": pd.array([" Ana ", "Bia", "   ", None], dtype="string")})
    cleaned, [result] = run(frame, {"operation": "trim_text"})
    assert cleaned["nome"].tolist()[:2] == ["Ana", "Bia"]
    assert pd.isna(cleaned.loc[2, "nome"])
    assert result.changes == {"columns": ["nome"], "cells_changed": 2}


def test_steps_run_in_order(sales: pd.DataFrame) -> None:
    # Tirar espaços primeiro faz "Pao " das linhas 2 e 5 ficarem iguais de novo.
    cleaned, results = run(
        sales,
        {"operation": "trim_text", "columns": ["produto"]},
        {"operation": "remove_duplicate_rows"},
    )
    assert cleaned["produto"].tolist() == ["Cafe", "Pao", "Leite", "Bolo"]
    assert [r.operation for r in results] == ["trim_text", "remove_duplicate_rows"]


# --- Conferência da receita ------------------------------------------------------------


def problems(frame: pd.DataFrame, *operations: dict[str, Any]) -> list[str]:
    return check_recipe(recipe(*operations), profile_dataframe(frame), MAX)


def test_columns_are_checked_step_by_step(sales: pd.DataFrame) -> None:
    found = problems(
        sales,
        {"operation": "remove_columns", "columns": ["preco"]},
        {"operation": "fill_empty", "column": "preco", "method": "mean"},
    )
    assert found == ["Step 2 (fill_empty): column 'preco' does not exist at this step."]


def test_fill_rules_follow_the_column_type(sales: pd.DataFrame) -> None:
    assert problems(sales, {"operation": "fill_empty", "column": "produto", "method": "mean"}) == [
        "Step 1 (fill_empty): the mean needs a numeric column; 'produto' is categorical."
    ]
    assert problems(
        sales, {"operation": "fill_empty", "column": "preco", "method": "value", "value": "zero"}
    ) == ["Step 1 (fill_empty): 'preco' is numeric; the value must be a number."]
    assert problems(sales, {"operation": "fill_empty", "column": "preco", "method": "value"}) == [
        "Step 1 (fill_empty): choose the value to fill empty cells with."
    ]
    assert problems(
        sales, {"operation": "fill_empty", "column": "preco", "method": "median", "value": 1}
    ) == ["Step 1 (fill_empty): a value is only used with the method 'value', not 'median'."]


def test_a_conversion_changes_what_later_steps_can_do(sales: pd.DataFrame) -> None:
    # Depois de virar número, "quantidade" aceita a mediana.
    assert (
        problems(
            sales,
            {"operation": "convert_type", "column": "quantidade", "to": "number"},
            {"operation": "fill_empty", "column": "quantidade", "method": "median"},
        )
        == []
    )


def test_at_least_one_column_must_remain(sales: pd.DataFrame) -> None:
    found = problems(
        sales, {"operation": "remove_columns", "columns": ["produto", "preco", "quantidade"]}
    )
    assert found == ["Step 1 (remove_columns): at least one column must remain."]


def test_trimming_a_numeric_column_is_refused(sales: pd.DataFrame) -> None:
    found = problems(sales, {"operation": "trim_text", "columns": ["preco"]})
    assert found == ["Step 1 (trim_text): column 'preco' is numeric, not text."]


def test_the_number_of_steps_is_limited(sales: pd.DataFrame) -> None:
    steps = recipe(*[{"operation": "remove_duplicate_rows"}] * 3)
    assert check_recipe(steps, profile_dataframe(sales), 2) == [
        "A cleaning can have at most 2 steps."
    ]


def test_unknown_operations_and_fields_are_refused() -> None:
    with pytest.raises(ValidationError):
        recipe({"operation": "run_python", "code": "import os"})
    with pytest.raises(ValidationError):
        recipe({"operation": "remove_duplicate_rows", "where": "preco > 10"})
    with pytest.raises(ValidationError):
        Recipe.model_validate({"operations": []})


def test_a_cleaning_that_removes_every_row_is_refused() -> None:
    frame = pd.DataFrame({"a": [None, None], "b": [1, 2]})
    steps = recipe({"operation": "remove_rows_with_empty", "columns": ["a"]})
    with pytest.raises(CleaningError, match="leave no rows"):
        apply_recipe(frame, steps)


def test_filling_a_column_with_no_values_explains_why() -> None:
    frame = pd.DataFrame({"a": [None, None], "b": [1.0, 2.0]}, dtype="float64")
    steps = recipe({"operation": "fill_empty", "column": "a", "method": "mean"})
    with pytest.raises(CleaningError, match=r"Step 1 .*no values"):
        apply_recipe(frame, steps)
