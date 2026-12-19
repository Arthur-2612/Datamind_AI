import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import Environment, Settings


def test_cors_origins_accepts_comma_separated_string() -> None:
    settings = Settings(cors_origins="http://a.test, http://b.test ,")  # type: ignore[arg-type]
    assert settings.cors_origins == ["http://a.test", "http://b.test"]


def test_development_gets_non_empty_jwt_secret() -> None:
    settings = Settings(environment=Environment.DEVELOPMENT, jwt_secret_key=SecretStr(""))
    assert len(settings.jwt_secret_key.get_secret_value()) >= 32


def test_production_rejects_short_jwt_secret() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        Settings(environment=Environment.PRODUCTION, jwt_secret_key=SecretStr("short"))


def test_production_requires_secure_cookies() -> None:
    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        Settings(
            environment=Environment.PRODUCTION,
            jwt_secret_key=SecretStr("x" * 40),
            cookie_secure=False,
        )


@pytest.mark.parametrize(
    ("model", "gemini", "anthropic", "expected"),
    [
        (None, "key", None, False),
        ("", "key", None, False),
        ("gemini-pro", None, None, False),
        ("gemini-pro", "key", None, True),
        ("claude-sonnet", None, None, False),
        ("claude-sonnet", None, "key", True),
        ("openai/gpt", "key", "key", False),  # provedor não suportado
    ],
)
def test_llm_configured(
    model: str | None, gemini: str | None, anthropic: str | None, expected: bool
) -> None:
    settings = Settings(
        llm_default_model=model,
        gemini_api_key=SecretStr(gemini) if gemini else None,
        anthropic_api_key=SecretStr(anthropic) if anthropic else None,
    )
    assert settings.llm_configured is expected
