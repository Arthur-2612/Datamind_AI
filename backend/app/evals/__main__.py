"""Linha de comando da avaliação.

    uv run python -m app.evals run --set v1                 # plano fixo, sem LLM
    uv run python -m app.evals run --set v1 --planner llm   # precisa de modelo e chave
    uv run python -m app.evals run --set v1 --case sales-quality

O relatório (JSON e Markdown) vai para ``evals/results/``, que fica fora do Git.
A saída termina com código 1 se algum caso falhar, para servir no CI.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from app.analysis.heavy import HeavyLimits
from app.analysis.llm import AnalysisLlm
from app.core.config import get_settings
from app.evals.runner import SETS_DIR, CaseResult, load_set, run_case, to_json, to_markdown

RESULTS_DIR = SETS_DIR / "results"

NO_LLM = (
    "The llm planner needs a configured model: set LLM_DEFAULT_MODEL and the "
    "provider's API key (GEMINI_API_KEY or ANTHROPIC_API_KEY), "
    "or run with --planner template."
)


def _build_llm() -> AnalysisLlm:
    # Importado só aqui: o modo template não precisa carregar o ADK.
    from app.analysis.agents import AdkAnalysisLlm, resolve_model

    settings = get_settings()
    model = resolve_model(settings)
    if model is None:
        raise SystemExit(NO_LLM)
    return AdkAnalysisLlm(model, requests_per_minute=settings.llm_requests_per_minute)


async def _run(version: str, planner: str, case_id: str | None) -> list[CaseResult]:
    settings = get_settings()
    if planner == "llm" and not settings.llm_configured:
        raise SystemExit(NO_LLM)
    llm = _build_llm() if planner == "llm" else None
    limits = HeavyLimits(
        memory_mb=settings.heavy_tool_memory_mb,
        timeout_seconds=settings.heavy_tool_timeout_seconds,
        max_rows=settings.heavy_tool_max_rows,
    )
    cases = load_set(version).cases
    if case_id is not None:
        cases = [case for case in cases if case.id == case_id]
        if not cases:
            raise SystemExit(f"Case '{case_id}' is not in set {version}.")
    results = []
    for case in cases:
        result = await run_case(case, llm, limits, settings.llm_prices)
        print(f"{'pass' if result.passed else 'FAIL'}  {case.id}", flush=True)
        results.append(result)
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.evals")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="Run an evaluation set.")
    run.add_argument("--set", dest="version", default="v2")
    run.add_argument("--planner", choices=["template", "llm"], default="template")
    run.add_argument("--case", dest="case_id")
    args = parser.parse_args(argv)

    results = asyncio.run(_run(args.version, args.planner, args.case_id))

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    base = RESULTS_DIR / f"{args.version}-{args.planner}-{stamp}"
    Path(f"{base}.json").write_text(
        json.dumps(to_json(args.version, args.planner, results), indent=2), encoding="utf-8"
    )
    Path(f"{base}.md").write_text(
        to_markdown(args.version, args.planner, results), encoding="utf-8"
    )
    passed = sum(r.passed for r in results)
    print(f"{passed}/{len(results)} passed. Report: {base}.md")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
