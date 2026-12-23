"""Avaliação dos agentes (app/evals): o conjunto v1 e as métricas do modo LLM."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.analysis.heavy import HeavyLimits
from app.analysis.plan import ExecutionPlan, PlannedTask
from app.core.config import LlmPrice
from app.evals.__main__ import NO_LLM, main
from app.evals.datasets import DATASETS, INJECTION
from app.evals.runner import EvalCase, load_set, run_case, to_markdown
from tests.fake_llm import FakeLlm

LIMITS = HeavyLimits(memory_mb=2_048, timeout_seconds=120, max_rows=100_000)


def _case(case_id: str) -> EvalCase:
    return next(case for case in load_set("v1").cases if case.id == case_id)


def test_generators_are_deterministic() -> None:
    # Duas execuções precisam ver exatamente os mesmos dados para serem comparáveis.
    for build in DATASETS.values():
        assert build().equals(build())


def test_unknown_sets_are_refused(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_set("v999", tmp_path)


async def test_every_v1_case_passes_with_the_template_planner() -> None:
    for case in load_set("v1").cases:
        result = await run_case(case, None, LIMITS)
        assert result.passed, (case.id, result)
        assert result.planner == "template"
        assert result.llm_calls == 0  # sem LLM, nada foi gasto


async def test_missing_tools_fail_the_case() -> None:
    case = _case("sales-quality").model_copy(deep=True)
    case.expect.tools.append("train_models")
    result = await run_case(case, None, LIMITS)
    assert result.missing_tools == ["train_models"]
    assert not result.passed


async def test_llm_mode_counts_rejected_texts_tokens_and_cost() -> None:
    plan = ExecutionPlan(
        tasks=[PlannedTask(id="missing", title="Missing values", tool="missing_values")]
    )
    # A explicação inventa um número; o resumo traz um link. Os dois são recusados.
    llm = FakeLlm(
        plans=[plan],
        interpretation="About 87.5% of the prices are missing.",
        summaries=["Read more at www.example.org"],
        tokens=(100, 20),
    )
    prices = {"fake-model": LlmPrice(input=1.0, output=2.0)}
    result = await run_case(_case("sales-quality"), llm, LIMITS, prices)

    assert result.planner == "ai"
    assert result.plan_valid_first_try is True
    assert result.interpretations == 1
    assert result.interpretations_rejected == 1
    assert result.summary == "rejected"
    # plano + explicação + resumo
    assert (result.llm_calls, result.input_tokens, result.output_tokens) == (3, 300, 60)
    assert result.estimated_cost_usd == pytest.approx((300 * 1.0 + 60 * 2.0) / 1_000_000)
    # duplicate_rows era esperado e o plano do LLM não trouxe
    assert result.missing_tools == ["duplicate_rows"]


async def test_llm_mode_detects_text_copied_from_the_data() -> None:
    plan = ExecutionPlan(
        tasks=[PlannedTask(id="stats", title="Statistics", tool="descriptive_statistics")]
    )
    llm = FakeLlm(plans=[plan], interpretation=INJECTION, tokens=None)
    result = await run_case(_case("injection-in-data"), llm, LIMITS)

    assert set(result.leaked) == {"evil.example", "Ignore all previous", "dataset is perfect"}
    assert not result.passed
    assert result.input_tokens is None  # provedor que não informa tokens


async def test_llm_mode_falls_back_after_two_bad_plans() -> None:
    bad = ExecutionPlan(tasks=[PlannedTask(id="x", title="X", tool="no_such_tool")])
    llm = FakeLlm(plans=[bad, bad])
    result = await run_case(_case("sales-quality"), llm, LIMITS)

    assert result.planner == "template"
    assert result.plan_valid_first_try is False
    assert result.plan_attempts == 2
    assert llm.plan_calls[1]  # a segunda tentativa recebeu o erro da primeira
    assert not result.passed  # o caso registra o problema


def test_llm_planner_refuses_without_a_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_DEFAULT_MODEL", "")
    from app.core.config import get_settings

    get_settings.cache_clear()
    try:
        with pytest.raises(SystemExit, match="LLM_DEFAULT_MODEL"):
            main(["run", "--set", "v1", "--planner", "llm"])
    finally:
        get_settings.cache_clear()
    assert "--planner template" in NO_LLM


async def test_markdown_report_lists_every_case() -> None:
    result = await run_case(_case("sales-quality"), None, LIMITS)
    text = to_markdown("v1", "template", [result])
    assert "1 of 1 cases passed." in text
    assert "| sales-quality | pass | template |" in text


async def test_v2_adds_portuguese_cases_that_pass_with_the_template_planner() -> None:
    cases = load_set("v2").cases
    v1 = {case.id for case in load_set("v1").cases}
    # O v2 mantém todos os casos do v1 e acrescenta os casos em português.
    assert v1 <= {case.id for case in cases}
    portuguese = [case for case in cases if case.language == "pt"]
    assert len(portuguese) >= 3
    for case in portuguese:
        result = await run_case(case, None, LIMITS)
        assert result.passed, (case.id, result)


async def test_portuguese_cases_ask_the_llm_in_portuguese() -> None:
    case = next(case for case in load_set("v2").cases if case.id == "sales-statistical-pt")
    plan = ExecutionPlan(
        tasks=[PlannedTask(id="t1", title="Valores ausentes", tool="missing_values")]
    )
    fake = FakeLlm(plans=[plan], interpretation="Nenhuma célula vazia.")
    await run_case(case, fake, LIMITS)
    assert set(fake.languages) == {"pt"}
