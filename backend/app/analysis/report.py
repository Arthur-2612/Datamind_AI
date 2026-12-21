"""Relatório da análise (ADR-0016, item 7).

O relatório tem duas partes:

1. **Destaques**, montados aqui sem LLM: os principais números de cada tarefa
   concluída e a lista do que falhou. Sempre existem.
2. **Resumo executivo**, escrito pelo LLM quando há um configurado. Antes de
   ser aceito, **todo número do texto é conferido** contra os números dos
   resultados. Um número sem origem faz o texto ser recusado.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any, Protocol

from pydantic import BaseModel, Field

from app.analysis.results import Fact, ToolResult

MAX_FACTS_PER_TASK = 6
MAX_SUMMARY_CHARS = 2500
# Inteiros pequenos ("3 groups", "two models") aparecem em qualquer texto.
SMALL_INTEGER = 10

# Um número no texto: 12, -3.5, 1,234.56 ou 45%. O "olhar para trás" evita
# pegar pedaços de palavras ("Q3") ou o "-" de datas como 2026-01-05.
# Links no texto do LLM: os resultados nunca têm links, então um link só pode
# ter vindo de uma instrução escondida nos dados (prompt injection).
LINK = re.compile(r"https?://|www\.|\]\(", re.IGNORECASE)
NUMBER = re.compile(r"(?<![\w.])-?\d+(?:,\d{3})*(?:\.\d+)?%?")


class Highlight(BaseModel):
    task: str
    agent: str
    facts: list[Fact]


class Report(BaseModel):
    summary: str | None = None
    # Por que não há resumo (sem LLM, falha ou número sem origem).
    summary_note: str | None = None
    highlights: list[Highlight] = Field(default_factory=list)
    problems: list[str] = Field(default_factory=list)


class TaskLike(Protocol):
    """O que o relatório lê de uma tarefa (a tabela ``analysis_tasks`` tem isso).

    Um Protocol evita importar os modelos do banco aqui, o que criaria um
    ciclo de imports (os schemas da API importam este arquivo).
    """

    title: str
    agent: str
    status: str
    result: dict[str, Any] | None
    error_message: str | None


def build_report(tasks: Iterable[TaskLike]) -> Report:
    """Destaques e problemas, direto dos resultados gravados."""
    report = Report()
    for task in tasks:
        if task.status == "completed" and task.result is not None:
            result = ToolResult.model_validate(task.result)
            report.highlights.append(
                Highlight(
                    task=task.title, agent=task.agent, facts=result.facts[:MAX_FACTS_PER_TASK]
                )
            )
        elif task.status in ("failed", "skipped"):
            reason = task.error_message or "No reason was recorded."
            report.problems.append(f"{task.title}: {reason}")
    return report


# --- Conferência dos números -----------------------------------------------------


def _numbers(text: str) -> list[str]:
    return NUMBER.findall(text)


def _as_float(raw: str) -> float:
    return float(raw.rstrip("%").replace(",", ""))


def known_numbers(results: Iterable[ToolResult]) -> list[float]:
    """Todo número que aparece nos fatos e tabelas (também dentro de textos)."""
    found: list[float] = []

    def add(value: object) -> None:
        if isinstance(value, bool) or value is None:
            return
        if isinstance(value, int | float):
            found.append(float(value))
        elif isinstance(value, str):
            found.extend(_as_float(raw) for raw in _numbers(value))

    for result in results:
        for fact in result.facts:
            add(fact.label)
            add(fact.value)
        for table in result.tables:
            for column in table.columns:
                add(column)
            for row in table.rows:
                for cell in row:
                    add(cell)
        for note in result.notes:
            add(note)
    return found


def _matches(value: float, decimals: int, known: float) -> bool:
    """O número do texto é o número conhecido arredondado (ou em %)?"""
    tolerance = 0.5 * 10**-decimals + 1e-9
    # O sinal fica de fora: "a negative correlation of 0.8" descreve -0.8.
    return any(abs(abs(value) - abs(candidate)) <= tolerance for candidate in (known, known * 100))


def unsupported_numbers(text: str, known: list[float]) -> list[str]:
    """Números do texto que não vêm dos resultados."""
    bad = []
    for raw in _numbers(text):
        value = _as_float(raw)
        if value.is_integer() and abs(value) <= SMALL_INTEGER:
            continue
        digits = raw.rstrip("%")
        decimals = len(digits.split(".")[1]) if "." in digits else 0
        if not any(_matches(value, decimals, number) for number in known):
            bad.append(raw)
    return bad


def has_link(text: str) -> bool:
    """O texto traz um endereço web ou um link em Markdown?"""
    return LINK.search(text) is not None
