"""O LLM de uma análise, contando os tokens gastos (ADR-0006).

O motor (``engine.py``) não chama o LLM direto: chama este "medidor", que
repassa o pedido e anota cada chamada em ``llm_calls``. Assim o custo de cada
análise fica registrado e existe um teto de tokens por análise.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis.llm import AnalysisLlm
from app.analysis.plan import AnalysisType, ExecutionPlan
from app.analysis.report import Report
from app.analysis.results import ToolResult
from app.analysis.usage import TokenUsage
from app.i18n import Locale
from app.models import Analysis, AnalysisTask, LlmCall
from app.schemas.dataset import DatasetProfile


class LlmMeter:
    """O LLM de uma análise, com registro de cada chamada e orçamento de tokens.

    Tem os mesmos métodos do LLM, mas antes de devolver a resposta grava uma
    linha em ``llm_calls`` com os tokens informados pelo provedor. Quando o
    total passa de ``LLM_MAX_TOKENS_PER_ANALYSIS``, ``exhausted`` fica
    verdadeiro e o motor para de chamar o LLM: o resto da análise roda como no
    modo sem LLM (ADR-0006), e os resultados das ferramentas não mudam.
    """

    def __init__(self, db: AsyncSession, analysis: Analysis, llm: AnalysisLlm, budget: int):
        self._db = db
        self._analysis = analysis
        self._llm = llm
        self.budget = budget
        self.used = 0
        # O texto do LLM sai no idioma em que a análise foi pedida (ADR-0022).
        self.language: Locale = "pt" if analysis.language == "pt" else "en"

    @property
    def model(self) -> str:
        return self._llm.model

    @property
    def exhausted(self) -> bool:
        return self.used >= self.budget

    def _record(
        self, purpose: str, agent: str, task_key: str | None, usage: list[TokenUsage]
    ) -> None:
        for call in usage:
            self.used += call.total
            self._db.add(
                LlmCall(
                    analysis_id=self._analysis.id,
                    task_key=task_key,
                    agent=agent,
                    purpose=purpose,
                    model=call.model[:100],
                    input_tokens=call.input_tokens,
                    output_tokens=call.output_tokens,
                    duration_ms=call.duration_ms,
                )
            )

    async def plan(
        self,
        question: str,
        analysis_type: AnalysisType,
        profile: DatasetProfile,
        feedback: list[str] | None,
        target: str | None,
    ) -> ExecutionPlan:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.plan(
                question,
                analysis_type,
                profile,
                feedback,
                target,
                usage=usage,
                language=self.language,
            )
        finally:
            # Grava mesmo quando o plano vem inválido: os tokens foram gastos.
            self._record("plan", "orchestrator", None, usage)

    async def interpret(self, task: AnalysisTask, result: ToolResult, question: str | None) -> str:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.interpret(
                task.agent, task.title, result, question, usage=usage, language=self.language
            )
        finally:
            self._record("interpret", task.agent, task.key, usage)

    async def summarize(
        self, question: str | None, report: Report, feedback: list[str] | None
    ) -> str:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.summarize(
                question, report, feedback, usage=usage, language=self.language
            )
        finally:
            self._record("summarize", "report_writer", None, usage)
