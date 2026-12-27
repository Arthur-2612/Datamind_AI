"""Application settings loaded from environment variables.

Every operational limit is configurable; defaults are documented in
``.env.example`` and ``docs/architecture/02-architecture-overview.md``.
"""

from __future__ import annotations

import json
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class LlmPrice(BaseModel):
    """Preço de um modelo de linguagem em dólares por milhão de tokens."""

    input: float = Field(ge=0)
    output: float = Field(ge=0)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- Application -------------------------------------------------------
    app_name: str = "DataMind AI"
    environment: Environment = Environment.DEVELOPMENT
    log_level: str = "INFO"
    log_json: bool = True
    api_prefix: str = "/api/v1"
    # Demonstração pública: a tela avisa para usar só dados fictícios (ADR-0024).
    demo_mode: bool = False
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000"]
    )

    # --- Infrastructure ----------------------------------------------------
    database_url: str = "postgresql+asyncpg://datamind:datamind@localhost:5432/datamind"
    database_pool_size: int = Field(default=10, ge=1)
    database_max_overflow: int = Field(default=10, ge=0)
    database_echo: bool = False
    redis_url: str = "redis://localhost:6379/0"
    # Pasta dos arquivos enviados. Fora do Docker fica em backend/storage (ignorada
    # pelo git); o Docker usa /data/storage, num volume próprio.
    storage_root: str = "storage"
    # "database" guarda também uma cópia de cada arquivo no PostgreSQL, para
    # hospedagens que apagam o disco (ADR-0024). O limite total só vale nesse modo.
    storage_backend: Literal["local", "database"] = "local"
    storage_max_total_bytes: int = Field(default=700 * 1024 * 1024, ge=1024)

    # --- Retenção (ADR-0019) -------------------------------------------------
    # Dias até apagar de vez o que foi excluído e os registros temporários.
    retention_days_deleted: int = Field(default=30, ge=1)
    retention_days_events: int = Field(default=90, ge=1)
    retention_days_sessions: int = Field(default=30, ge=1)
    retention_days_reset_tokens: int = Field(default=7, ge=1)
    retention_days_audit: int = Field(default=365, ge=1)
    # De quantas em quantas horas a API roda a retenção; 0 desliga (use então
    # o comando "python -m app.retention" num agendador externo).
    retention_interval_hours: float = Field(default=24, ge=0)

    # --- Observabilidade (opcional, ADR-0019) ---------------------------------
    # Endereço do coletor OpenTelemetry (ex.: http://otel-collector:4318).
    # Vazio = telemetria desligada.
    otel_exporter_otlp_endpoint: str | None = None
    otel_service_name: str = "datamind-api"

    # --- Security ----------------------------------------------------------
    jwt_secret_key: SecretStr = SecretStr("")
    jwt_algorithm: str = "HS256"
    access_token_ttl_seconds: int = Field(default=15 * 60, ge=60)
    refresh_token_ttl_seconds: int = Field(default=30 * 24 * 3600, ge=3600)
    password_reset_ttl_seconds: int = Field(default=3600, ge=300)
    cookie_secure: bool = True
    cookie_domain: str | None = None
    password_min_length: int = Field(default=10, ge=8)
    argon2_time_cost: int = Field(default=3, ge=1)
    argon2_memory_cost_kib: int = Field(default=64 * 1024, ge=8 * 1024)
    argon2_parallelism: int = Field(default=2, ge=1)
    rate_limit_auth_per_minute: int = Field(default=10, ge=1)
    # Limites por usuário nas ações que gastam CPU, disco ou LLM (ADR-0019).
    rate_limit_uploads_per_hour: int = Field(default=30, ge=1)
    rate_limit_analyses_per_hour: int = Field(default=30, ge=1)
    rate_limit_predictions_per_minute: int = Field(default=60, ge=1)
    rate_limit_exports_per_minute: int = Field(default=30, ge=1)
    # Limite geral de toda a API, por usuário (ou por IP antes do login).
    rate_limit_api_per_minute: int = Field(default=600, ge=1)
    frontend_base_url: str = "http://localhost:3000"
    # Código de convite: quando preenchido, só cria conta quem o souber (ADR-0024).
    registration_code: SecretStr | None = None
    # Segredo que o frontend envia em cada pedido, para uma API com endereço
    # público só aceitar o que vem dele (ADR-0024). Vazio = não confere.
    origin_secret: SecretStr | None = None

    # --- Mail (optional) ---------------------------------------------------
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_from: str = "DataMind AI <no-reply@datamind.local>"
    smtp_starttls: bool = True

    # --- Datasets ----------------------------------------------------------
    upload_max_bytes: int = Field(default=200 * 1024 * 1024, ge=1024)
    # Um .xlsx é um zip: limite do conteúdo depois de descompactado (bomba zip).
    xlsx_max_unpacked_bytes: int = Field(default=1024 * 1024 * 1024, ge=1024)
    dataset_max_rows: int = Field(default=5_000_000, ge=1)
    dataset_max_columns: int = Field(default=1_000, ge=1)
    # Limpeza (ADR-0020): versões por dataset e passos por receita.
    dataset_max_versions: int = Field(default=20, ge=2)
    cleaning_max_operations: int = Field(default=20, ge=1, le=100)

    # --- Ferramentas pesadas (ADR-0016) ------------------------------------
    # Memória extra que o processo filho pode usar, além das bibliotecas.
    heavy_tool_memory_mb: int = Field(default=2_048, ge=64)
    heavy_tool_timeout_seconds: float = Field(default=300, gt=0)
    heavy_tool_max_rows: int = Field(default=100_000, ge=100)

    # --- Previsões em lote (ADR-0018) ---------------------------------------
    predict_max_bytes: int = Field(default=5 * 1024 * 1024, ge=1024)
    predict_max_rows: int = Field(default=10_000, ge=1)

    # --- Eventos ao vivo (SSE, ADR-0017) -----------------------------------
    # De quanto em quanto tempo o stream procura eventos novos no banco.
    sse_poll_seconds: float = Field(default=1.0, gt=0)
    # Comentário vazio que mantém proxies com a conexão aberta.
    sse_heartbeat_seconds: float = Field(default=15.0, gt=0)
    # Duração máxima de uma conexão; o navegador reconecta e continua.
    sse_max_seconds: float = Field(default=1_800.0, gt=0)

    # --- LLM ---------------------------------------------------------------
    llm_default_model: str | None = None
    # Orçamento de tokens de uma análise; ao acabar, o resto roda sem LLM.
    llm_max_tokens_per_analysis: int = Field(default=200_000, ge=1_000)
    # Preços por modelo, em dólares por milhão de tokens, como JSON. Exemplo:
    # {"gemini-2.5-flash": {"input": 0.30, "output": 2.50}}. Sem preço, o
    # custo aparece como "não disponível".
    llm_prices: Annotated[dict[str, LlmPrice], NoDecode] = Field(default_factory=dict)
    # Máximo de pedidos ao modelo por minuto, para todo o servidor. Vazio: sem
    # limite. O plano gratuito do Gemini aceita 5; acima disso ele recusa (429).
    llm_requests_per_minute: int | None = Field(default=None, ge=1)
    gemini_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("llm_prices", mode="before")
    @classmethod
    def _parse_prices(cls, value: object) -> object:
        # Vem do ambiente como texto JSON; vazio (o padrão no Docker) = sem preços.
        if isinstance(value, str):
            return json.loads(value) if value.strip() else {}
        return value

    # No .env, estas variáveis vazias ("LLM_DEFAULT_MODEL=") valem "não definido".
    @field_validator(
        "llm_default_model",
        "llm_requests_per_minute",
        "registration_code",
        "origin_secret",
        mode="before",
    )
    @classmethod
    def _empty_is_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @model_validator(mode="after")
    def _validate_secrets(self) -> Settings:
        secret = self.jwt_secret_key.get_secret_value()
        if self.environment is Environment.PRODUCTION:
            if len(secret) < 32:
                raise ValueError("JWT_SECRET_KEY must be at least 32 characters in production")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
        elif not secret:
            # Development and tests get an explicit, clearly non-production key.
            self.jwt_secret_key = SecretStr("insecure-development-key-change-me-0123456789")
        return self

    @field_validator("origin_secret")
    @classmethod
    def _long_origin_secret(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None and len(value.get_secret_value()) < 32:
            raise ValueError("ORIGIN_SECRET must be at least 32 characters")
        return value

    @property
    def is_production(self) -> bool:
        return self.environment is Environment.PRODUCTION

    @property
    def llm_configured(self) -> bool:
        """True quando há um modelo padrão e a chave do provedor dele.

        Provedores suportados: Gemini (``gemini-*``) e Claude (``claude-*``).
        """
        model = self.llm_default_model
        if model is None:
            return False
        if model.startswith("gemini"):
            return self.gemini_api_key is not None
        if model.startswith("claude"):
            return self.anthropic_api_key is not None
        return False


@lru_cache
def get_settings() -> Settings:
    return Settings()
