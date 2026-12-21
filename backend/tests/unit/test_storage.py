from __future__ import annotations

from pathlib import Path

import pytest

from app.infrastructure.storage import LocalStorage, UnsafePathError


def test_keys_stay_inside_the_root(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    target = storage.prepare("datasets/abc/original.csv")
    assert target == tmp_path.resolve() / "datasets" / "abc" / "original.csv"
    assert target.parent.is_dir()


@pytest.mark.parametrize("key", ["../outside.csv", "datasets/../../etc/passwd", "/etc/passwd", ""])
def test_rejects_keys_that_escape_the_root(tmp_path: Path, key: str) -> None:
    with pytest.raises(UnsafePathError):
        LocalStorage(tmp_path).path(key)
