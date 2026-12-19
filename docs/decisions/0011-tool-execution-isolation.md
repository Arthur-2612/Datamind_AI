# ADR-0011 — Isolamento da execução computacional

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
Treino de modelos e estatísticas em datasets grandes consomem CPU e memória.
A especificação proíbe `eval`/`exec` de código arbitrário e exige limites de
CPU, memória, tempo e rede.

## Decisão
- **Nenhuma ferramenta executa código gerado.** O LLM só escolhe ferramentas
  registradas e passa parâmetros validados por Pydantic.
- Ferramentas pesadas (marcadas `heavy=True` no registro) rodam em um
  **`ProcessPoolExecutor`** dentro do worker, com `resource.setrlimit`
  (memória e CPU) no processo filho e timeout pelo executor. Um filho que
  estoura limites é descartado sem derrubar o worker.
- O container `worker` tem limites de CPU/memória no Compose e não recebe
  credenciais além das necessárias (banco, Redis, chave de LLM).
- Ferramentas recebem **referência** à versão do dataset e carregam os dados
  por um `DatasetLoader` que verifica o escopo (usuário/projeto).
- Execução de código customizado em sandbox fica **fora do escopo** atual
  (citado na especificação como "futuro").

## Consequências
- Um modelo que exige memória demais falha com erro claro e não afeta outras
  análises.
- Overhead de serialização entre processos; mitigado passando caminhos de
  arquivo Parquet, não DataFrames.
