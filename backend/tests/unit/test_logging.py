import json
import logging

import pytest

from app.core.context import bind_correlation, clear_correlation, current_request_id
from app.core.logging import REDACTED, configure_logging, get_logger, redact_sensitive


def test_redact_sensitive_masks_secret_like_keys() -> None:
    event = {
        "event": "login",
        "password": "hunter2",
        "refresh_token": "abc",
        "Authorization": "Bearer x",
        "email": "a@b.test",
    }
    result = redact_sensitive(None, "info", event)
    assert result["password"] == REDACTED
    assert result["refresh_token"] == REDACTED
    assert result["Authorization"] == REDACTED
    assert result["email"] == "a@b.test"


def test_json_logs_include_correlation_ids(capsys: pytest.CaptureFixture[str]) -> None:
    configure_logging("INFO", json_output=True)
    bind_correlation(request_id="req-12345678", analysis_id="a1")
    try:
        get_logger("test").info("something_happened", password="nope")
    finally:
        clear_correlation()
        logging.getLogger().handlers.clear()

    line = capsys.readouterr().out.strip().splitlines()[-1]
    record = json.loads(line)
    assert record["event"] == "something_happened"
    assert record["request_id"] == "req-12345678"
    assert record["analysis_id"] == "a1"
    assert record["password"] == REDACTED
    assert record["level"] == "info"


def test_bind_correlation_rejects_unknown_keys() -> None:
    with pytest.raises(ValueError, match="Unknown correlation keys"):
        bind_correlation(customer="x")


def test_clear_correlation_resets_request_id() -> None:
    bind_correlation(request_id="req-abcdefgh")
    assert current_request_id() == "req-abcdefgh"
    clear_correlation()
    assert current_request_id() is None
