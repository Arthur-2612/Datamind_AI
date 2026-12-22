"""Execução isolada das ferramentas pesadas: processos filhos de verdade.

As funções abaixo ficam no topo do módulo porque o processo filho as importa
pelo nome (o "spawn" não copia funções definidas dentro de um teste).
"""

from __future__ import annotations

import os
import time
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from app.analysis.heavy import HeavyLimits, run_heavy
from app.analysis.results import Fact, ToolResult
from app.analysis.tools.base import Params, ToolError, read_sample


class NoParams(Params):
    pass


class SleepParams(Params):
    seconds: float


def count_rows(frame: pd.DataFrame, params: NoParams) -> ToolResult:
    return ToolResult(facts=[Fact(label="Rows", value=len(frame))])


def refuse(frame: pd.DataFrame, params: NoParams) -> ToolResult:
    raise ToolError("Column 'x' has too few values.")


def sleep(frame: pd.DataFrame, params: SleepParams) -> ToolResult:
    time.sleep(params.seconds)
    return ToolResult()


def allocate_too_much(frame: pd.DataFrame, params: NoParams) -> ToolResult:
    blocks = [bytearray(64 * 1024 * 1024) for _ in range(64)]  # 4 GB
    return ToolResult(facts=[Fact(label="Blocks", value=len(blocks))])


def crash(frame: pd.DataFrame, params: NoParams) -> ToolResult:
    os._exit(1)  # morre sem responder, como se o sistema o tivesse encerrado


def bug(frame: pd.DataFrame, params: NoParams) -> ToolResult:
    return ToolResult(facts=[Fact(label="x", value=1 / 0)])


LIMITS = HeavyLimits(memory_mb=256, timeout_seconds=30, max_rows=1_000)


@pytest.fixture(scope="module")
def parquet(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("heavy") / "data.parquet"
    pd.DataFrame({"n": range(5_000)}).to_parquet(path)
    return path


def test_read_sample_keeps_small_tables_and_samples_big_ones(tmp_path: Path) -> None:
    small_path = tmp_path / "small.parquet"
    pd.DataFrame({"n": range(10)}).to_parquet(small_path)
    small, note = read_sample(small_path, 10)
    assert small["n"].tolist() == list(range(10))
    assert note is None

    # Vários grupos de linhas, para a amostra atravessar mais de um.
    big_path = tmp_path / "big.parquet"
    pq.write_table(pa.table({"n": range(1_000)}), big_path, row_group_size=64)
    sample, note = read_sample(big_path, 100)
    again, _ = read_sample(big_path, 100)
    assert len(sample) == 100
    assert sample.index.is_monotonic_increasing  # a ordem original é mantida
    assert (sample["n"].to_numpy() == sample.index.to_numpy()).all()  # índice = linha original
    assert sample.equals(again)  # semente fixa: sempre as mesmas linhas
    assert note == "Used a random sample of 100 of 1,000 rows."


def test_result_comes_back_from_the_child_with_a_sampling_note(parquet: Path) -> None:
    result = run_heavy(count_rows, NoParams(), parquet, LIMITS)
    assert result.facts == [Fact(label="Rows", value=1_000)]
    assert result.notes == ["Used a random sample of 1,000 of 5,000 rows."]


@pytest.mark.skipif(not Path("/proc/self/statm").exists(), reason="memory limit needs Linux")
def test_reading_happens_before_the_memory_limit(parquet: Path) -> None:
    # Regressão: com o limite ativo antes da leitura, o leitor de Parquet não
    # conseguia criar suas threads ("Failed to launch worker thread"). Com 32 MB
    # isso acontecia sempre; agora o arquivo é lido antes de limitar.
    tight = HeavyLimits(memory_mb=32, timeout_seconds=30, max_rows=10_000)
    result = run_heavy(count_rows, NoParams(), parquet, tight)
    assert result.facts == [Fact(label="Rows", value=5_000)]


def test_tool_errors_keep_their_message(parquet: Path) -> None:
    with pytest.raises(ToolError, match="too few values"):
        run_heavy(refuse, NoParams(), parquet, LIMITS)


def test_a_slow_task_is_killed_at_the_time_limit(parquet: Path) -> None:
    limits = HeavyLimits(memory_mb=256, timeout_seconds=3, max_rows=1_000)
    started = time.monotonic()
    with pytest.raises(ToolError, match="longer than 3 seconds"):
        run_heavy(sleep, SleepParams(seconds=60), parquet, limits)
    assert time.monotonic() - started < 20


@pytest.mark.skipif(not Path("/proc/self/statm").exists(), reason="memory limit needs Linux")
def test_a_task_over_the_memory_limit_is_stopped(parquet: Path) -> None:
    with pytest.raises(ToolError, match="more memory than the limit of 256 MB"):
        run_heavy(allocate_too_much, NoParams(), parquet, LIMITS)


def test_a_child_that_dies_is_reported(parquet: Path) -> None:
    with pytest.raises(ToolError, match="stopped unexpectedly"):
        run_heavy(crash, NoParams(), parquet, LIMITS)


def test_unexpected_errors_are_not_shown_as_tool_errors(parquet: Path) -> None:
    with pytest.raises(RuntimeError, match="ZeroDivisionError"):
        run_heavy(bug, NoParams(), parquet, LIMITS)
