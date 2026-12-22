"""Comando para rodar a retenção uma vez: ``python -m app.retention``.

Útil quando a tarefa periódica da API está desligada
(``RETENTION_INTERVAL_HOURS=0``) e a retenção roda por um agendador externo,
como o cron do servidor:

    docker compose exec api python -m app.retention

Imprime em JSON o que foi apagado.
"""

from __future__ import annotations

import asyncio
import json

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.database.session import create_engine, create_session_factory
from app.infrastructure.storage import LocalStorage
from app.services.retention import run_retention


async def main() -> int:
    settings = get_settings()
    configure_logging(settings.log_level, json_output=settings.log_json)
    engine = create_engine(settings)
    try:
        result = await run_retention(
            create_session_factory(engine), LocalStorage(settings.storage_root), settings
        )
    finally:
        await engine.dispose()
    print(json.dumps({"skipped": result.skipped, **result.counts()}))
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
