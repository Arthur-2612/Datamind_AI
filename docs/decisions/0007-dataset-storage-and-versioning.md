# ADR-0007 — Armazenamento e versionamento de datasets em Parquet

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
Usuários enviam CSV, XLSX, Parquet e JSON. O original deve ser preservado,
transformações geram novas versões rastreáveis, e as ferramentas precisam ler
os dados rapidamente e com tipos consistentes.

## Decisão
- O arquivo enviado é salvo **intacto** em
  `users/{user_id}/projects/{project_id}/datasets/originals/{dataset_id}.{ext}`
  com nome interno (UUID); o nome original vai só para o banco.
- O *ingest* faz parse com limites (tamanho, linhas, colunas, tempo), infere
  tipos e grava a **versão 1** como **Parquet** em `datasets/versions/`.
- Toda ferramenta lê **sempre uma versão Parquet**, nunca o original.
- Transformações do Data Engineer criam a versão N+1 com
  `parent_version_id` e `transformation_metadata` (lista ordenada de operações
  com parâmetros), permitindo refazer a cadeia.
- Validações de upload: extensão permitida, *magic bytes*/assinatura coerente
  com a extensão, tamanho máximo, XLSX sem macros (`.xlsm` rejeitado), JSON com
  profundidade limitada, colunas e células com tamanho máximo, nomes de colunas
  normalizados e únicos.
- Leitura paginada no backend para preview; o frontend nunca recebe o dataset
  inteiro.

## Alternativas consideradas
- **Manter o formato original para análise:** tipos inconsistentes (CSV) e
  leitura lenta.
- **Guardar dados no PostgreSQL:** proibido para arquivos grandes.

## Consequências
- Leitura colunar rápida e tipada com PyArrow.
- Custo de armazenamento duplicado (original + versões), aceitável e com
  política de retenção configurável.
