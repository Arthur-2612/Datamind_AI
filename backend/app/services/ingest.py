"""Leitura de planilhas e conversão para Parquet.

Fluxo: arquivo original (CSV/XLSX/Parquet/JSON) -> tabela do pandas
(DataFrame) -> limpeza básica -> arquivo Parquet (a "versão 1").

Por que Parquet? É um formato de tabela compacto e rápido de ler, que guarda
o tipo de cada coluna (número, data, texto). Toda análise futura lê dele, e
não do arquivo original.

Este módulo não acessa o banco: recebe caminhos e devolve resultados. Isso o
torna fácil de testar.
"""

from __future__ import annotations

import csv
import json
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from app.schemas.dataset import DatasetProfile, FileFormat
from app.services.profiling import profile_dataframe

# Linhas por "bloco" dentro do Parquet. A pré-visualização lê só os blocos
# necessários em vez do arquivo inteiro (veja datasets.read_preview).
ROW_GROUP_SIZE = 10_000

# Datas no formato AAAA-MM-DD (com ou sem hora) são convertidas para data.
_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?")


class IngestError(ValueError):
    """Problema no conteúdo do arquivo. A mensagem é mostrada ao usuário."""


@dataclass(frozen=True)
class Limits:
    max_rows: int
    max_columns: int


@dataclass(frozen=True)
class IngestResult:
    row_count: int
    column_count: int
    profile: DatasetProfile


def ingest_file(
    source: Path, file_format: FileFormat, target: Path, limits: Limits
) -> IngestResult:
    """Lê o arquivo, limpa, grava em Parquet e calcula o perfil."""
    frame = read_table(source, file_format, limits)
    frame = normalize(frame)
    write_parquet(frame, target)
    return IngestResult(
        row_count=len(frame),
        column_count=len(frame.columns),
        profile=profile_dataframe(frame),
    )


# --- Leitura ---------------------------------------------------------------


def read_table(path: Path, file_format: FileFormat, limits: Limits) -> pd.DataFrame:
    readers = {
        FileFormat.CSV: _read_csv,
        FileFormat.XLSX: _read_xlsx,
        FileFormat.PARQUET: _read_parquet,
        FileFormat.JSON: _read_json,
    }
    try:
        frame = readers[file_format](path, limits)
    except IngestError:
        raise
    except (ValueError, UnicodeDecodeError, pa.ArrowException, zipfile.BadZipFile) as exc:
        # Erros de formato das bibliotecas viram uma mensagem compreensível.
        raise IngestError(f"The {file_format.upper()} file could not be read.") from exc

    if frame.empty or len(frame.columns) == 0:
        raise IngestError("The file has no data rows.")
    if len(frame) > limits.max_rows:
        raise IngestError(f"The file has more than the {limits.max_rows:,} row limit.")
    if len(frame.columns) > limits.max_columns:
        raise IngestError(f"The file has more than the {limits.max_columns:,} column limit.")
    return frame


def _read_csv(path: Path, limits: Limits) -> pd.DataFrame:
    sample = path.read_bytes()[: 64 * 1024]
    encoding = _guess_encoding(sample)
    delimiter = _guess_delimiter(sample.decode(encoding, errors="ignore"))
    return pd.read_csv(
        path,
        sep=delimiter,
        encoding=encoding,
        # Planilhas brasileiras com ";" costumam usar vírgula decimal (1,5).
        decimal="," if delimiter == ";" else ".",
        # Lemos uma linha a mais que o limite só para saber se ele foi ultrapassado.
        nrows=limits.max_rows + 1,
    )


def _guess_encoding(sample: bytes) -> str:
    """UTF-8 é o padrão; arquivos antigos do Excel no Brasil costumam vir em Latin-1."""
    try:
        # Ignora os 3 últimos bytes: a amostra pode ter cortado um acento ao meio.
        sample[:-3].decode("utf-8")
    except UnicodeDecodeError:
        return "latin-1"
    return "utf-8-sig"  # "-sig" remove o BOM que o Excel coloca no início


def _guess_delimiter(text: str) -> str:
    try:
        return csv.Sniffer().sniff(text, delimiters=",;\t|").delimiter
    except csv.Error:
        return ","  # o Sniffer não decidiu (ex.: arquivo com uma coluna só)


def _read_xlsx(path: Path, limits: Limits) -> pd.DataFrame:
    # Lê só a primeira aba da planilha.
    return pd.read_excel(path, sheet_name=0, engine="openpyxl", nrows=limits.max_rows + 1)


def _read_parquet(path: Path, limits: Limits) -> pd.DataFrame:
    # O Parquet informa o número de linhas sem precisar ler os dados.
    if pq.ParquetFile(path).metadata.num_rows > limits.max_rows:
        raise IngestError(f"The file has more than the {limits.max_rows:,} row limit.")
    return pd.read_parquet(path)


def _read_json(path: Path, limits: Limits) -> pd.DataFrame:
    """Aceita uma lista de objetos ``[{...}, {...}]`` ou JSON Lines (um objeto por linha)."""
    text = path.read_text(encoding="utf-8-sig")
    stripped = text.lstrip()
    if stripped.startswith("["):
        records = json.loads(stripped)
    else:
        records = [json.loads(line) for line in stripped.splitlines() if line.strip()]
    if not isinstance(records, list) or not all(isinstance(r, dict) for r in records):
        raise IngestError("The JSON must be a list of objects, one per table row.")
    if len(records) > limits.max_rows:
        raise IngestError(f"The file has more than the {limits.max_rows:,} row limit.")
    return pd.DataFrame.from_records(records)


# --- Limpeza ---------------------------------------------------------------


def normalize(frame: pd.DataFrame) -> pd.DataFrame:
    """Ajustes mínimos e previsíveis. Nunca remove nem altera valores de dados."""
    # Cópia rasa: no pandas 3 (copy-on-write) trocar colunas aqui não altera
    # o DataFrame de quem chamou, e não duplicamos a memória da tabela.
    frame = frame.copy(deep=False)
    frame.columns = normalize_column_names([str(c) for c in frame.columns])
    for name in frame.columns:
        column = frame[name]
        if column.dtype == object or pd.api.types.is_string_dtype(column):
            frame[name] = _text_or_dates(column)
    return frame.reset_index(drop=True)


def normalize_column_names(names: list[str]) -> list[str]:
    """Tira espaços, dá nome a colunas vazias e diferencia nomes repetidos.

    Exemplo: ["id", " ", "id"] -> ["id", "column_2", "id_2"]
    """
    result: list[str] = []
    seen: set[str] = set()
    for position, raw in enumerate(names, start=1):
        name = " ".join(raw.split()) or f"column_{position}"
        candidate, suffix = name, 2
        while candidate in seen:
            candidate = f"{name}_{suffix}"
            suffix += 1
        seen.add(candidate)
        result.append(candidate)
    return result


def _text_or_dates(column: pd.Series) -> pd.Series:
    """Converte colunas de texto que são, na verdade, datas ISO (2026-01-31).

    Só converte se TODOS os valores preenchidos tiverem esse formato; caso
    contrário mantém como texto. Valores que não são texto (ex.: objetos
    vindos de JSON) viram texto para poderem ser gravados no Parquet.
    """
    if column.dtype == object:
        # Coluna mista (comum em JSON): cada valor precisa ser olhado em Python.
        filled = column.dropna()
        as_text = filled.map(lambda v: v if isinstance(v, str) else json.dumps(v, default=str))
        text = pd.Series(pd.NA, index=column.index, dtype="string")
        text[filled.index] = as_text.astype("string")
    else:
        # Já é texto (o pandas 3 lê CSV assim): a conversão e a busca pelo
        # padrão de data rodam vetorizadas, sem laço em Python. Em 5 milhões
        # de linhas, a normalização caiu de 21 s para poucos segundos
        # (docs/development/performance.md).
        text = column.astype("string")
    filled_text = text.dropna()
    if len(filled_text) > 0 and filled_text.str.match(_ISO_DATE.pattern).all():
        try:
            return pd.to_datetime(text, format="ISO8601")
        except (ValueError, TypeError):
            pass  # parecia data mas não era (ex.: 2026-13-45); fica como texto
    return text


# --- Gravação --------------------------------------------------------------


def write_parquet(frame: pd.DataFrame, target: Path) -> None:
    table = pa.Table.from_pandas(frame, preserve_index=False)
    target.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(table, target, row_group_size=ROW_GROUP_SIZE)


# --- Validação do arquivo enviado -------------------------------------------


def check_signature(
    path: Path, file_format: FileFormat, *, max_unpacked_bytes: int | None = None
) -> None:
    """Confere se o conteúdo bate com a extensão (ex.: um .xlsx é mesmo um Excel).

    Também recusa planilhas com macros, que podem conter código malicioso, e
    "bombas zip": um .xlsx é um zip, e um arquivo de poucos KB pode descompactar
    para vários GB e esgotar a memória do servidor. O tamanho descompactado
    declarado no zip é confiável para isso porque o Python nunca lê além dele.
    """
    head = path.read_bytes()[:8192]
    if file_format is FileFormat.XLSX:
        if not head.startswith(b"PK\x03\x04"):
            raise IngestError("The file is not a valid .xlsx spreadsheet.")
        try:
            with zipfile.ZipFile(path) as archive:
                if any(n.lower().endswith("vbaproject.bin") for n in archive.namelist()):
                    raise IngestError("Spreadsheets with macros are not accepted.")
                unpacked = sum(info.file_size for info in archive.infolist())
                if max_unpacked_bytes is not None and unpacked > max_unpacked_bytes:
                    raise IngestError(
                        "The spreadsheet is too large once unpacked "
                        f"(limit {max_unpacked_bytes // (1024 * 1024)} MB)."
                    )
        except zipfile.BadZipFile as exc:
            raise IngestError("The file is not a valid .xlsx spreadsheet.") from exc
    elif file_format is FileFormat.PARQUET:
        if not head.startswith(b"PAR1"):
            raise IngestError("The file is not a valid Parquet file.")
    elif b"\x00" in head:
        # CSV e JSON são texto; um byte nulo indica arquivo binário renomeado.
        raise IngestError(f"The file does not look like a text {file_format.upper()} file.")
