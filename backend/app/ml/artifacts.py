"""O que se sabe de um modelo treinado e como guardar o arquivo dele.

O arquivo do modelo é um *pickle* (via ``joblib``). Abrir um pickle
**executa código**, então um arquivo adulterado poderia rodar qualquer coisa
no servidor. Por isso (ADR-0018, item 6):

- só existem arquivos que o próprio servidor gravou (não há upload de modelos);
- o caminho é montado aqui a partir dos ids, nunca vem da pessoa;
- o SHA-256 do arquivo fica no banco e é conferido **antes** de abrir.
"""

from __future__ import annotations

import hashlib
import uuid
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

ColumnType = Literal["number", "boolean", "category"]


class InputColumn(BaseModel):
    """Uma coluna que o modelo espera receber para prever."""

    name: str
    type: ColumnType
    # Só dicas para o formulário, observadas nos dados de treino:
    minimum: float | None = None
    maximum: float | None = None
    categories: list[str] = Field(default_factory=list)
    # Falso quando havia mais categorias do que as listadas: aí não dá para
    # saber se um valor novo era desconhecido do modelo.
    all_categories_listed: bool = True


class Metric(BaseModel):
    """Uma métrica do modelo, já calculada no treino."""

    name: str
    value: float
    # Diz à tela qual valor é melhor ao comparar (F1 maior; RMSE menor).
    higher_is_better: bool


class ModelInfo(BaseModel):
    """Tudo que o registro guarda sobre o modelo recomendado."""

    algorithm: str
    problem_type: Literal["classification", "regression"]
    target_column: str
    features: list[str]
    input_schema: list[InputColumn]
    metrics: list[Metric]
    training_rows: int
    # Na classificação, as classes que o modelo pode responder.
    classes: list[str] = Field(default_factory=list)


class ModelToSave:
    """O modelo recomendado ainda em memória, dentro do processo do treino."""

    def __init__(self, pipeline: Any, info: ModelInfo) -> None:
        self.pipeline = pipeline
        self.info = info


class SavedModel(BaseModel):
    """O modelo depois de gravado: a descrição e o hash do arquivo."""

    info: ModelInfo
    sha256: str


class TamperedModelError(Exception):
    """O arquivo mudou desde que o servidor o gravou: não pode ser aberto."""


def model_key(project_id: uuid.UUID, model_id: uuid.UUID) -> str:
    """Chave do arquivo no storage. Só ids: nada vindo da pessoa vira caminho."""
    return f"models/{project_id}/{model_id}.joblib"


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def save_model(pipeline: Any, path: Path) -> str:
    """Grava o pipeline e devolve o SHA-256 do arquivo gravado."""
    import joblib

    path.parent.mkdir(parents=True, exist_ok=True)
    # Grava num arquivo temporário e renomeia: quem ler nunca vê um arquivo pela metade.
    partial = path.with_suffix(".partial")
    joblib.dump(pipeline, partial, compress=3)
    partial.replace(path)
    return file_sha256(path)


def load_model(path: Path, expected_sha256: str) -> Any:
    """Abre o modelo só se o arquivo for exatamente o que o servidor gravou."""
    import joblib

    if file_sha256(path) != expected_sha256:
        raise TamperedModelError(f"Model file {path.name} does not match its recorded hash.")
    return joblib.load(path)
