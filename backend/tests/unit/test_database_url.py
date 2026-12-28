"""O endereço do banco como o Neon e o Render entregam (ADR-0024)."""

from __future__ import annotations

import ssl

import pytest

from app.database.url import prepare_database_url


@pytest.mark.parametrize("prefix", ["postgres", "postgresql", "postgresql+asyncpg"])
def test_every_postgres_prefix_uses_the_async_driver(prefix: str) -> None:
    url, options = prepare_database_url(f"{prefix}://ana:s%40nha@db.example:5432/datamind")

    assert url.drivername == "postgresql+asyncpg"
    assert (url.username, url.password, url.host) == ("ana", "s@nha", "db.example")
    assert (url.port, url.database) == (5432, "datamind")
    assert options == {}


def test_required_tls_also_checks_the_certificate() -> None:
    url, options = prepare_database_url(
        "postgresql://ana:senha@db.example/datamind?sslmode=require&channel_binding=require"
    )

    assert dict(url.query) == {}  # o asyncpg recusaria estas opções
    context = options["ssl"]
    assert isinstance(context, ssl.SSLContext)
    assert context.verify_mode is ssl.CERT_REQUIRED
    assert context.check_hostname is True


def test_other_options_of_the_address_are_kept() -> None:
    url, options = prepare_database_url(
        "postgresql://ana@db.example/datamind?sslmode=disable&application_name=demo"
    )

    assert dict(url.query) == {"application_name": "demo"}
    assert options == {}
