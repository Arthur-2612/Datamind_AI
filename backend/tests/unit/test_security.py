from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import Settings
from app.core.security import (
    InvalidTokenError,
    PasswordHasher,
    create_access_token,
    decode_access_token,
    generate_opaque_token,
    hash_opaque_token,
    tokens_match,
)


@pytest.fixture
def hasher(settings: Settings) -> PasswordHasher:
    return PasswordHasher(settings)


def test_password_hash_is_argon2id_and_verifies(hasher: PasswordHasher) -> None:
    hashed = hasher.hash("correct horse battery")
    assert hashed.startswith("$argon2id$")
    assert hasher.verify(hashed, "correct horse battery")
    assert not hasher.verify(hashed, "wrong password")


def test_verify_returns_false_for_garbage_hash(hasher: PasswordHasher) -> None:
    assert hasher.verify("not-a-hash", "anything") is False


def test_needs_rehash_when_parameters_change(settings: Settings) -> None:
    weak = PasswordHasher(settings)
    hashed = weak.hash("password-123")
    stronger = PasswordHasher(settings.model_copy(update={"argon2_time_cost": 2}))
    assert stronger.needs_rehash(hashed)
    assert not weak.needs_rehash(hashed)


def test_access_token_roundtrip(settings: Settings) -> None:
    user_id, session_id = uuid.uuid4(), uuid.uuid4()
    token, expires_at = create_access_token(settings, user_id=user_id, session_id=session_id)
    claims = decode_access_token(settings, token)
    assert claims.user_id == user_id
    assert claims.session_id == session_id
    assert abs((claims.expires_at - expires_at).total_seconds()) < 1


def test_expired_access_token_is_rejected(settings: Settings) -> None:
    past = datetime.now(UTC) - timedelta(hours=2)
    token, _ = create_access_token(
        settings, user_id=uuid.uuid4(), session_id=uuid.uuid4(), now=past
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(settings, token)


def test_token_signed_with_other_key_is_rejected(settings: Settings) -> None:
    forged = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "sid": str(uuid.uuid4()),
            "type": "access",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=5),
        },
        "attacker-key-attacker-key-attacker-key",
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(settings, forged)


def test_none_algorithm_is_rejected(settings: Settings) -> None:
    unsigned = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "sid": str(uuid.uuid4()),
            "type": "access",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=5),
        },
        key=None,
        algorithm="none",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(settings, unsigned)


def test_wrong_token_type_is_rejected(settings: Settings) -> None:
    token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "sid": str(uuid.uuid4()),
            "type": "refresh",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=5),
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError, match="Not an access token"):
        decode_access_token(settings, token)


def test_opaque_tokens_are_random_and_hash_deterministically() -> None:
    first, second = generate_opaque_token(), generate_opaque_token()
    assert first != second
    assert len(first) >= 43
    assert hash_opaque_token(first) == hash_opaque_token(first)
    assert len(hash_opaque_token(first)) == 64


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [("abc", "abc", True), ("abc", "abd", False), (None, "abc", False), ("", "", False)],
)
def test_tokens_match(a: str | None, b: str | None, expected: bool) -> None:
    assert tokens_match(a, b) is expected
