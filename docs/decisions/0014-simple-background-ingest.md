# ADR-0014 — Processamento de datasets com tarefas em segundo plano do FastAPI

- **Status:** Aceita (substitui a ADR-0004 apenas para a ingestão de datasets)
- **Data:** 2026-12-19

## Contexto
O dono do projeto está no início da graduação e pediu um código mais simples
de entender. A ADR-0004 previa uma fila de jobs no PostgreSQL e um processo
`worker` separado. Para a Fase 2 (envio e leitura de planilhas), isso traz
muitos conceitos novos de uma vez (fila, travas `SKIP LOCKED`, heartbeat,
recuperação) para pouco ganho com poucos usuários.

## Decisão
- Depois do upload, a própria API processa o arquivo com `BackgroundTasks`
  do FastAPI: lê a planilha com pandas, grava a versão 1 em Parquet e calcula
  o perfil das colunas.
- O status fica no banco (`uploaded` → `processing` → `ready` ou `failed`),
  então a interface sempre sabe em que pé está.
- Se a API reiniciar no meio do processamento, ao subir de novo ela marca como
  `failed` os datasets que ficaram em `processing`, com uma mensagem clara.
  O usuário reenvia o arquivo.
- O processamento roda numa thread (`asyncio.to_thread`) para não travar os
  outros pedidos enquanto o pandas trabalha.
- Comentários de código passam a ser escritos em português, explicando o
  porquê de cada parte; nomes no código continuam em inglês.

## Alternativas consideradas
- **Fila no PostgreSQL + worker (ADR-0004):** mais robusta, mas é o conceito
  mais difícil do projeto. Continua sendo o plano para as análises com agentes
  (Fase 3), que duram mais e precisam de cancelamento.
- **Processar dentro do próprio pedido de upload:** o navegador ficaria
  esperando até o fim, e arquivos grandes estourariam o tempo limite.

## Consequências
- Bem menos código e conceitos na Fase 2.
- Um processamento interrompido por reinício não é retomado sozinho; ele é
  marcado como falho e precisa de reenvio.
- O trabalho pesado divide a máquina com a API. Os limites de tamanho
  (`UPLOAD_MAX_BYTES`, `DATASET_MAX_ROWS`, `DATASET_MAX_COLUMNS`) evitam abusos.
