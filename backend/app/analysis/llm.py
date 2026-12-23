"""O que o motor de análises espera de um LLM.

O motor não conhece Gemini, Claude nem o ADK: ele só conversa com algo que
tenha os métodos abaixo (um "Protocol", que em Python é um contrato de
formato). A implementação real fica em ``app/analysis/agents.py``; nos testes
usamos uma versão falsa. Sem LLM configurado, o motor recebe ``None``.
"""

from __future__ import annotations

from typing import Protocol

from app.analysis.plan import AnalysisType, ExecutionPlan
from app.analysis.report import Report
from app.analysis.results import ToolResult
from app.analysis.usage import TokenUsage
from app.i18n import Locale
from app.schemas.dataset import DatasetProfile


class AnalysisLlm(Protocol):
    @property
    def model(self) -> str:
        """Identificador do modelo, gravado na análise para auditoria."""
        ...

    async def plan(
        self,
        question: str,
        analysis_type: AnalysisType,
        profile: DatasetProfile,
        feedback: list[str] | None = None,
        target: str | None = None,
        usage: list[TokenUsage] | None = None,
        language: Locale = "en",
    ) -> ExecutionPlan:
        """Monta um plano para a pergunta.

        ``feedback`` traz os erros da tentativa anterior; ``target`` é a coluna
        a prever escolhida pela pessoa (análises de machine learning).
        """
        ...

    async def interpret(
        self,
        agent: str,
        title: str,
        result: ToolResult,
        question: str | None,
        usage: list[TokenUsage] | None = None,
        language: Locale = "en",
    ) -> str:
        """O ``agent`` dono da tarefa explica o resultado, sem criar números novos."""
        ...

    async def summarize(
        self,
        question: str | None,
        report: Report,
        feedback: list[str] | None = None,
        usage: list[TokenUsage] | None = None,
        language: Locale = "en",
    ) -> str:
        """Resumo executivo a partir dos destaques. ``feedback`` lista números recusados."""
        ...
