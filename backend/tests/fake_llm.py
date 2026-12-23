"""LLM falso, usado só nos testes (ADR-0006).

Ele devolve respostas programadas, para testarmos o motor sem chave nem rede.
Nunca é usado pelo código da aplicação.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from app.analysis.plan import AnalysisType, ExecutionPlan
from app.analysis.report import Report
from app.analysis.results import ToolResult
from app.analysis.usage import TokenUsage
from app.schemas.dataset import DatasetProfile


class FakeLlm:
    def __init__(
        self,
        plans: list[ExecutionPlan | Exception] | None = None,
        interpretation: str | Exception = "A short explanation.",
        on_interpret: Callable[[], Awaitable[None]] | None = None,
        summaries: list[str | Exception] | None = None,
        tokens: tuple[int | None, int | None] | None = None,
    ) -> None:
        self.plans = list(plans or [])
        self.interpretation = interpretation
        self.on_interpret = on_interpret
        self.plan_calls: list[list[str] | None] = []  # feedback recebido em cada chamada
        self.interpreted: list[str] = []
        # Resumos devolvidos em ordem; o último se repete.
        self.summaries = list(summaries or ["The analysis finished."])
        self.summary_calls: list[list[str] | None] = []
        # Tokens (entrada, saída) informados em cada chamada; None = provedor
        # que não informa tokens.
        self.tokens = tokens
        self.languages: list[str] = []  # idioma pedido em cada chamada (ADR-0022)

    def _spend(self, usage: list[TokenUsage] | None) -> None:
        if usage is not None and self.tokens is not None:
            usage.append(TokenUsage("fake-model", self.tokens[0], self.tokens[1], duration_ms=5))

    @property
    def model(self) -> str:
        return "fake-model"

    async def plan(
        self,
        question: str,
        analysis_type: AnalysisType,
        profile: DatasetProfile,
        feedback: list[str] | None = None,
        target: str | None = None,
        usage: list[TokenUsage] | None = None,
        language: str = "en",
    ) -> ExecutionPlan:
        self.languages.append(language)
        self.plan_calls.append(feedback)
        self._spend(usage)
        answer = self.plans.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    async def interpret(
        self,
        agent: str,
        title: str,
        result: ToolResult,
        question: str | None,
        usage: list[TokenUsage] | None = None,
        language: str = "en",
    ) -> str:
        self.languages.append(language)
        self.interpreted.append(title)
        self._spend(usage)
        if self.on_interpret:
            await self.on_interpret()
        if isinstance(self.interpretation, Exception):
            raise self.interpretation
        return self.interpretation

    async def summarize(
        self,
        question: str | None,
        report: Report,
        feedback: list[str] | None = None,
        usage: list[TokenUsage] | None = None,
        language: str = "en",
    ) -> str:
        self.languages.append(language)
        self.summary_calls.append(feedback)
        self._spend(usage)
        answer = self.summaries.pop(0) if len(self.summaries) > 1 else self.summaries[0]
        if isinstance(answer, Exception):
            raise answer
        return answer
