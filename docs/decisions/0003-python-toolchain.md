# ADR-0003 — Toolchain Python: 3.12, uv, Ruff, MyPy e Pytest

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
A especificação pede Python 3.12 e menciona `requirements.txt`. Precisamos de
builds reprodutíveis no Docker e no CI, e de verificação estática rigorosa.

## Decisão
- **Python 3.12** na imagem Docker e no CI (todas as dependências o suportam).
- **uv** com `pyproject.toml` e `uv.lock` como fonte da verdade das dependências.
  Um `requirements.txt` é **exportado** do lock (`uv export`) para quem precisar,
  mas não é editado à mão.
- Grupos de dependências: `main` (runtime) e `dev` (pytest, ruff, mypy, tipos).
- **Ruff** para lint e formatação (substitui black, isort e flake8).
- **MyPy** em modo `strict` para `app/` (com exceções documentadas para
  bibliotecas sem tipos, como statsmodels).
- **Pytest** com `pytest-asyncio` e `httpx` para testes de API.

## Alternativas consideradas
- **pip + requirements.txt:** sem lock transitivo confiável.
- **Poetry:** mais lento e com resolução menos previsível que uv.

## Consequências
- `uv sync --frozen` garante o mesmo ambiente em dev, CI e Docker.
- Um único comando de qualidade: `uv run ruff check && uv run mypy && uv run pytest`.
