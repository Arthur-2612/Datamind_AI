"""Armazenamento de arquivos no disco.

Os arquivos dos usuários ficam numa pasta raiz (STORAGE_ROOT), organizados
por "chaves" como ``datasets/<id>/original.csv``. Usamos chaves em vez de
caminhos livres para que nenhum dado vindo do usuário vire caminho no disco.
"""

from __future__ import annotations

from pathlib import Path


class UnsafePathError(ValueError):
    """A chave tentou sair da pasta raiz (ex.: ``../../etc/passwd``)."""


class LocalStorage:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root).resolve()

    def path(self, key: str) -> Path:
        """Converte uma chave num caminho real, garantindo que fica dentro da raiz.

        Isso evita o ataque de "path traversal", em que alguém usa ``..``
        para ler ou escrever arquivos fora da pasta permitida.
        """
        candidate = (self.root / key).resolve()
        if not candidate.is_relative_to(self.root) or candidate == self.root:
            raise UnsafePathError(f"Chave de armazenamento inválida: {key!r}")
        return candidate

    def prepare(self, key: str) -> Path:
        """Devolve o caminho da chave, criando as pastas intermediárias."""
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)
