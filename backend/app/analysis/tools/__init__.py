"""Registro das ferramentas de análise.

Uma ferramenta é uma função Python comum que recebe a tabela (DataFrame) e
parâmetros já validados, e devolve um ``ToolResult``. O registro abaixo é a
única lista de ferramentas que um plano pode usar: o LLM não consegue chamar
nada que não esteja aqui.
"""

from __future__ import annotations

from types import MappingProxyType

from app.analysis.tools import (
    anomaly_detector,
    data_analyst,
    data_engineer,
    ml_engineer,
    statistician,
)
from app.analysis.tools.base import Agent, ToolError, ToolSpec

_ALL: list[ToolSpec] = [
    *data_engineer.TOOLS,
    *data_analyst.TOOLS,
    *statistician.TOOLS,
    *anomaly_detector.TOOLS,
    *ml_engineer.TOOLS,
]

# MappingProxyType = dicionário só de leitura: ninguém altera o registro depois.
TOOLS: MappingProxyType[str, ToolSpec] = MappingProxyType({tool.name: tool for tool in _ALL})

__all__ = ["TOOLS", "Agent", "ToolError", "ToolSpec"]
