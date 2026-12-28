"""Prepara o endereço do banco para o driver que a API usa (ADR-0024).

Serviços como Neon e Render entregam o endereço no formato comum do
PostgreSQL::

    postgresql://usuario:senha@servidor/banco?sslmode=require

A API usa o asyncpg, que pede o prefixo ``postgresql+asyncpg://`` e não
conhece ``sslmode`` nem ``channel_binding``. Aqui fazemos essa tradução, para
que a pessoa possa colar o endereço exatamente como recebeu.
"""

from __future__ import annotations

import ssl
from typing import Any

from sqlalchemy.engine import URL, make_url

ASYNC_DRIVER = "postgresql+asyncpg"
# Modos do PostgreSQL em que a conexão é obrigatoriamente criptografada.
_TLS_MODES = frozenset({"require", "verify-ca", "verify-full"})


def prepare_database_url(raw: str) -> tuple[URL, dict[str, Any]]:
    """Devolve o endereço para o SQLAlchemy e as opções extras da conexão."""
    url = make_url(raw)
    if url.drivername in {"postgres", "postgresql"}:
        url = url.set(drivername=ASYNC_DRIVER)

    mode = url.query.get("sslmode")
    # ``channel_binding`` sai porque o asyncpg não conhece a opção. Ela protege
    # contra alguém no meio da conexão, o que conferir o certificado já faz.
    url = url.difference_update_query(["sslmode", "channel_binding"])

    options: dict[str, Any] = {}
    if mode in _TLS_MODES:
        # O contexto padrão do Python confere o certificado e o nome do
        # servidor: mais rígido que o "require" do PostgreSQL, que só criptografa.
        options["ssl"] = ssl.create_default_context()
    return url, options
