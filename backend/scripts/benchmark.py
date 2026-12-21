"""Mede tempo e memória do caminho de um dataset grande (ADR-0019, item 7.6).

    uv run python scripts/benchmark.py                 # 100 mil, 1 milhão e 5 milhões de linhas
    uv run python scripts/benchmark.py --rows 100000   # só um tamanho

Para cada tamanho, gera um CSV sintético de 20 colunas e mede três etapas:

- ingest: ler o CSV, normalizar e gravar o Parquet (como no upload);
- profile: calcular o perfil do dataset;
- analysis: ler o Parquet e rodar as ferramentas dos planos fixos de análise
  exploratória e de anomalias (as pesadas rodam no processo isolado).

Cada etapa roda num processo novo, para que a memória de pico (``ru_maxrss``)
seja só dela. A linha "baseline" é o processo vazio com pandas carregado: o
custo real de cada etapa é o pico menos esse valor. Os números dependem da
máquina; anote-a junto com os resultados.
"""

from __future__ import annotations

import argparse
import multiprocessing
import resource
import sys
import tempfile
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np
import pandas as pd

DEFAULT_SIZES = [100_000, 1_000_000, 5_000_000]


def make_csv(rows: int, path: Path) -> None:
    """20 colunas: 12 numéricas, 5 categorias, 2 datas e 1 identificador."""
    rng = np.random.default_rng(1)
    data: dict[str, object] = {"id": np.arange(rows)}
    for i in range(8):
        data[f"num_{i}"] = rng.normal(100, 15, rows).round(3)
    for i in range(4):
        data[f"count_{i}"] = rng.integers(0, 1_000, rows)
    for i in range(5):
        labels = np.array([f"cat_{i}_{j}" for j in range(5 + i * 3)])
        data[f"cat_{i}"] = labels[rng.integers(0, len(labels), rows)]
    start = np.datetime64("2020-01-01")
    for i in range(2):
        days = rng.integers(0, 2_000, rows).astype("timedelta64[D]")
        data[f"date_{i}"] = np.datetime_as_string(start + days, unit="D")
    pd.DataFrame(data).to_csv(path, index=False)


# --- Etapas (cada uma roda num processo filho) ---------------------------------


def stage_generate(work: Path) -> None:
    # Também num processo filho: assim o processo principal fica pequeno e
    # não infla o pico medido nas etapas (um filho começa com a memória
    # residente de quem o criou).
    rows = int((work / "rows.txt").read_text())
    make_csv(rows, work / "data.csv")


def stage_baseline(work: Path) -> None:
    pass  # só o interpretador com os imports deste arquivo


def stage_ingest(work: Path) -> None:
    from app.schemas.dataset import FileFormat
    from app.services.ingest import Limits, normalize, read_table, write_parquet

    frame = read_table(work / "data.csv", FileFormat.CSV, Limits(10_000_000, 1_000))
    write_parquet(normalize(frame), work / "data.parquet")


def stage_profile(work: Path) -> None:
    from app.services.profiling import profile_dataframe

    profile_dataframe(pd.read_parquet(work / "data.parquet"))


def stage_analysis(work: Path) -> None:
    from app.analysis.heavy import HeavyLimits, run_heavy
    from app.analysis.plan import AnalysisType, template_plan, validate_plan
    from app.core.config import get_settings
    from app.services.profiling import profile_dataframe

    settings = get_settings()
    limits = HeavyLimits(
        memory_mb=settings.heavy_tool_memory_mb,
        timeout_seconds=settings.heavy_tool_timeout_seconds,
        max_rows=settings.heavy_tool_max_rows,
    )
    path = work / "data.parquet"
    frame = pd.read_parquet(path)
    profile = profile_dataframe(frame)
    done: set[str] = set()
    for kind in (AnalysisType.EXPLORATORY, AnalysisType.ANOMALY_DETECTION):
        for item in validate_plan(template_plan(kind, profile), profile):
            if item.spec.name in done:
                continue  # as duas análises começam pelas mesmas ferramentas
            done.add(item.spec.name)
            if item.spec.heavy:
                run_heavy(item.spec.run, item.params, path, limits)
            else:
                item.spec.run(frame, item.params)


STAGES: dict[str, Callable[[Path], None]] = {
    "generate": stage_generate,
    "baseline": stage_baseline,
    "ingest": stage_ingest,
    "profile": stage_profile,
    "analysis": stage_analysis,
}


def _child(name: str, work: Path, queue: multiprocessing.Queue[tuple[float, float]]) -> None:
    started = time.perf_counter()
    STAGES[name](work)
    seconds = time.perf_counter() - started
    # No Linux, ru_maxrss vem em KiB. RUSAGE_CHILDREN cobre o processo
    # isolado das ferramentas pesadas; vale o maior dos dois picos.
    peak_kib = max(
        resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
    )
    peak_mb = peak_kib / 1024
    queue.put((seconds, peak_mb))


def measure(name: str, work: Path) -> tuple[float, float]:
    context = multiprocessing.get_context("spawn")
    queue: multiprocessing.Queue[tuple[float, float]] = context.Queue()
    process = context.Process(target=_child, args=(name, work, queue))
    process.start()
    process.join()
    if process.exitcode != 0:
        raise RuntimeError(f"Stage {name} failed with exit code {process.exitcode}.")
    return queue.get()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rows", type=int, action="append", help="Rows to test (repeatable).")
    args = parser.parse_args()
    sizes = args.rows or DEFAULT_SIZES

    print("| Rows | CSV size | Stage | Seconds | Peak memory (MB) |")
    print("|---:|---:|---|---:|---:|")
    for rows in sizes:
        with tempfile.TemporaryDirectory(prefix="datamind-bench-") as tmp:
            work = Path(tmp)
            (work / "rows.txt").write_text(str(rows))
            measure("generate", work)
            size_mb = (work / "data.csv").stat().st_size / 1024 / 1024
            for name in STAGES:
                if name == "generate":
                    continue
                seconds, peak = measure(name, work)
                print(
                    f"| {rows:,} | {size_mb:,.0f} MB | {name} | {seconds:,.1f} | {peak:,.0f} |",
                    flush=True,
                )
    return 0


if __name__ == "__main__":
    sys.exit(main())
