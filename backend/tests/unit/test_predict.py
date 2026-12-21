"""Previsões: conferência dos valores contra o input_schema e o resultado do modelo."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import pytest

from app.ml.artifacts import InputColumn
from app.ml.predict import InvalidInputError, predict, prepare_record, read_batch

SCHEMA = [
    InputColumn(name="price", type="number", minimum=1, maximum=50),
    InputColumn(name="color", type="category", categories=["red", "blue"]),
    InputColumn(name="promo", type="boolean"),
]


def test_record_is_converted_to_the_training_types() -> None:
    prepared = prepare_record(SCHEMA, {"price": "12.5", "color": "red", "promo": "Yes"})
    row = prepared.frame.iloc[0]
    assert row["price"] == 12.5
    assert row["color"] == "red"
    assert row["promo"] is True
    assert prepared.frame["price"].dtype == float
    assert prepared.warnings == []


def test_blank_values_count_as_missing() -> None:
    prepared = prepare_record(SCHEMA, {"price": None, "color": " ", "promo": ""})
    row = prepared.frame.iloc[0]
    assert math.isnan(row["price"])
    assert all(pd.isna(row[name]) for name in ("color", "promo"))


@pytest.mark.parametrize(
    ("values", "problem"),
    [
        ({"color": "red", "promo": True}, "Missing column: price."),
        ({"price": "abc", "color": "red", "promo": True}, "price: 'abc' is not a number."),
        ({"price": True, "color": "red", "promo": True}, "price: 'True' is not a number."),
        ({"price": "inf", "color": "red", "promo": True}, "price: 'inf' is not a finite number."),
        ({"price": 1, "color": "red", "promo": "maybe"}, "promo: 'maybe' is not true or false."),
    ],
)
def test_values_that_do_not_fit_are_refused(values: dict[str, object], problem: str) -> None:
    with pytest.raises(InvalidInputError) as caught:
        prepare_record(SCHEMA, values)
    assert caught.value.problems == [problem]


def test_extra_columns_and_unseen_categories_are_reported() -> None:
    prepared = prepare_record(SCHEMA, {"price": 3, "color": "green", "promo": 0, "id": 9})
    assert prepared.warnings == [
        "Ignored columns the model does not use: id.",
        "color: the model never saw 'green' in training, so they count as an unknown category.",
    ]
    # Lista incompleta de categorias: não dá para afirmar que é desconhecida.
    partial = [
        *SCHEMA[:1],
        InputColumn(name="color", type="category", categories=["red"], all_categories_listed=False),
        SCHEMA[2],
    ]
    assert prepare_record(partial, {"price": 3, "color": "green", "promo": 0}).warnings == []


def test_batch_reads_text_and_numbers_each_problem_by_row() -> None:
    content = b"price,color,promo,note\n10,red,yes,=cmd\nabc,blue,no,x\n5,red,maybe,y\n"
    with pytest.raises(InvalidInputError) as caught:
        read_batch(SCHEMA, content, max_rows=100)
    assert caught.value.problems == [
        "Row 2, price: 'abc' is not a number.",
        "Row 3, promo: 'maybe' is not true or false.",
    ]

    good = "\ufeffprice,color,promo\n10,red,yes\n,blue,\n".encode()  # com BOM do Excel
    original, prepared = read_batch(SCHEMA, good, max_rows=100)
    assert list(original.columns) == ["price", "color", "promo"]
    assert original.iloc[1].tolist() == ["", "blue", ""]  # o arquivo original fica como veio
    assert prepared.frame["price"].tolist()[0] == 10.0


@pytest.mark.parametrize(
    ("content", "problem"),
    [
        (b"\xff\xfe\x00a", "The file must be a CSV saved as UTF-8."),
        (b"", "The file could not be read as a CSV with a header row."),
        (b"price,color,promo\n", "The file has no rows to predict."),
        (
            b"price,color,promo\n1,red,yes\n2,red,no\n3,red,no\n",
            "The file has 3 rows; the limit is 2.",
        ),
    ],
)
def test_batch_file_problems(content: bytes, problem: str) -> None:
    with pytest.raises(InvalidInputError) as caught:
        read_batch(SCHEMA, content, max_rows=2)
    assert caught.value.problems == [problem]


def test_problem_list_is_capped() -> None:
    lines = ["price,color,promo"] + ["abc,red,yes"] * 50
    with pytest.raises(InvalidInputError) as caught:
        read_batch(SCHEMA, "\n".join(lines).encode(), max_rows=100)
    assert len(caught.value.problems) == 20


def test_classification_probabilities_come_sorted() -> None:
    from sklearn.linear_model import LogisticRegression

    x = np.linspace(-3, 3, 60).reshape(-1, 1)
    model = LogisticRegression().fit(x, np.where(x[:, 0] > 0, "yes", "no"))
    [result] = predict(model, np.array([[2.5]]))
    assert result.value == "yes"
    labels = [label for label, _ in result.probabilities]
    assert labels == ["yes", "no"]
    assert sum(p for _, p in result.probabilities) == pytest.approx(1.0)
