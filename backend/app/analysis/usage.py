"""Uso do LLM: tokens de cada chamada, orçamento por análise e custo estimado.

Os tokens vêm do provedor (o ADK os entrega em ``usage_metadata``). Quando o
provedor não informa, o valor fica ``None``: zero seria um número inventado.
O custo nunca é gravado; é calculado na hora com a tabela de preços
configurada (``LLM_PRICES``), para deixar claro de onde veio o número.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Protocol

from app.core.config import LlmPrice


@dataclass(frozen=True)
class TokenUsage:
    """O que uma chamada ao LLM gastou, segundo o provedor."""

    model: str
    input_tokens: int | None
    output_tokens: int | None
    duration_ms: int

    @property
    def total(self) -> int:
        """Tokens conhecidos (para o orçamento); desconhecido conta como 0."""
        return (self.input_tokens or 0) + (self.output_tokens or 0)


class CallLike(Protocol):
    """Formato mínimo de uma chamada gravada (a linha de ``llm_calls``)."""

    model: str
    input_tokens: int | None
    output_tokens: int | None


@dataclass(frozen=True)
class UsageSummary:
    calls: int
    input_tokens: int | None
    output_tokens: int | None
    estimated_cost_usd: float | None


def summarize(calls: Iterable[CallLike], prices: dict[str, LlmPrice]) -> UsageSummary | None:
    """Soma as chamadas. ``None`` quando não houve nenhuma.

    Se alguma chamada não tem os tokens, o total fica desconhecido (``None``)
    em vez de mostrar uma soma parcial como se fosse completa. O mesmo vale
    para o custo, que também precisa do preço de todos os modelos usados.
    """
    calls = list(calls)
    if not calls:
        return None
    inputs = [call.input_tokens for call in calls]
    outputs = [call.output_tokens for call in calls]
    input_total = None if None in inputs else sum(i for i in inputs if i is not None)
    output_total = None if None in outputs else sum(o for o in outputs if o is not None)

    # O custo só existe se todas as chamadas tiverem tokens e preço.
    total = 0.0
    priced = True
    for call in calls:
        price = prices.get(call.model)
        if price is None or call.input_tokens is None or call.output_tokens is None:
            priced = False
            break
        total += (call.input_tokens * price.input + call.output_tokens * price.output) / 1_000_000
    return UsageSummary(
        calls=len(calls),
        input_tokens=input_total,
        output_tokens=output_total,
        estimated_cost_usd=round(total, 6) if priced else None,
    )
