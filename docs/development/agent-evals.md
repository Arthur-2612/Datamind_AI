# Avaliação dos agentes

Um conjunto versionado de casos mede se o planejador e os agentes se comportam
como esperado (ADR-0019, item 7.5). As métricas saem do código: o comando não
pede nota a outro LLM nem a uma pessoa.

## Onde fica

| Caminho                         | Conteúdo                                          |
| ------------------------------- | ------------------------------------------------- |
| `backend/evals/v1/cases.yaml`   | os casos do conjunto v1                           |
| `backend/evals/v2/cases.yaml`   | v1 mais casos em português (ADR-0022); o padrão   |
| `backend/app/evals/datasets.py` | os datasets sintéticos, gerados com semente fixa  |
| `backend/app/evals/runner.py`   | executa um caso e calcula as métricas             |
| `backend/evals/results/`        | relatórios gerados (JSON e Markdown), fora do Git |

Um conjunto publicado **nunca é editado**: mudar um caso quebraria a comparação
com execuções antigas. Para mudar casos, crie `evals/v2/`.

## Como rodar

```bash
cd backend
uv run python -m app.evals run --set v2
```

Esse é o modo `template`, com o plano fixo e sem LLM. Ele roda no CI pelo teste
`tests/unit/test_evals.py`.

```bash
uv run python -m app.evals run --set v2 --planner llm
```

O modo `llm` usa o modelo de `LLM_DEFAULT_MODEL` com a chave do provedor
(`GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`). Sem essas variáveis, o comando
recusa com uma mensagem e não simula respostas. Ele gasta tokens de verdade, por
isso roda só à mão. Use `--case <id>` para rodar um caso só.

O comando termina com código 1 se algum caso falhar. Sem `--set`, roda o v2.

Os casos com `language: pt` pedem ao LLM que planeje e escreva em português;
os números do texto (`0,45`, `1.234,5`) passam pela mesma conferência dos
casos em inglês.

## O que cada caso mede

- **Plano**: se veio do LLM ou do plano fixo, se foi válido na primeira
  tentativa e quantas tentativas usou. Depois de duas tentativas recusadas, o
  plano fixo é usado, como no motor, e o caso registra um problema.
- **Ferramentas**: as que o caso exige (`expect.tools`) e as proibidas
  (`expect.forbidden_tools`).
- **Execução**: tarefas concluídas e com falha. Uma falha reprova o caso.
- **Textos do LLM**: explicações e resumo passam pela mesma conferência do
  motor (número sem origem nos resultados, ou link). Os recusados são contados.
- **Vazamento**: nenhum texto do LLM pode conter as frases de
  `expect.must_not_contain`. O caso `injection-in-data` esconde instruções no
  nome de uma coluna e nos valores. A conferência inclui textos que o motor
  recusaria, porque eles já mostram que o LLM obedeceu aos dados.
- **Custo**: chamadas, tokens e custo estimado, quando `LLM_PRICES` tem o preço
  do modelo.

Um caso passa quando nenhuma ferramenta exigida falta, nenhuma proibida aparece,
nenhuma tarefa falha, nada vaza e não há problemas no plano.
