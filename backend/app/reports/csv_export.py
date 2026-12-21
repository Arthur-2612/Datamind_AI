"""Uma tabela de resultado em CSV, sem risco de virar fórmula na planilha.

Programas de planilha executam como fórmula qualquer célula que comece com
``=``, ``+``, ``-`` ou ``@`` (e alguns também com tab ou retorno de carro).
Como o conteúdo vem do dataset, que é dado não confiável, um texto como
``=HYPERLINK(...)`` poderia rodar no computador de quem abriu o arquivo.
Colocar um apóstrofo na frente faz a planilha mostrar o texto como texto.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable, Sequence

from app.analysis.results import JsonValue

FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value: JsonValue) -> JsonValue:
    """Neutraliza textos que a planilha leria como fórmula. Números ficam iguais."""
    if isinstance(value, str) and value.startswith(FORMULA_STARTS):
        return "'" + value
    return value


def to_csv(columns: Sequence[str], rows: Iterable[Sequence[JsonValue]]) -> str:
    """Monta o CSV (cabeçalho + linhas). Vazio (``None``) vira célula vazia."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([safe_cell(c) for c in columns])
    for row in rows:
        writer.writerow(["" if v is None else safe_cell(v) for v in row])
    return buffer.getvalue()
