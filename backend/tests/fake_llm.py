"""LLM falso, usado só nos testes (ADR-0006).

Ele devolve respostas programadas, para testarmos o motor sem chave nem rede.
Nunca é usado pelo código da aplicação.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from app.analysis.plan import AnalysisType, ExecutionPlan
from app.analysis.results import ToolResult
from app.schemas.dataset import DatasetProfile


class FakeLlm:
    def __init__(
        self,
        plans: list[ExecutionPlan | Exception] | None = None,
        interpretation: str | Exception = "A short explanation.",
        on_interpret: Callable[[], Awaitable[None]] | None = None,
    ) -> None:
        self.plans = list(plans or [])
        self.interpretation = interpretation
        self.on_interpret = on_interpret
        self.plan_calls: list[list[str] | None] = []  # feedback recebido em cada chamada
        self.interpreted: list[str] = []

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
    ) -> ExecutionPlan:
        self.plan_calls.append(feedback)
        answer = self.plans.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    async def interpret(
        self, agent: str, title: str, result: ToolResult, question: str | None
    ) -> str:
        self.interpreted.append(title)
        if self.on_interpret:
            await self.on_interpret()
        if isinstance(self.interpretation, Exception):
            raise self.interpretation
        return self.interpretation
