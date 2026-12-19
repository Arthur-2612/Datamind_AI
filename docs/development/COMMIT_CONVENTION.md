# Convenção de commits

[Conventional Commits](https://www.conventionalcommits.org/), mensagens em inglês.

```
type(scope): imperative summary in lowercase, no trailing period

Optional body explaining what changed and why, wrapped at 72 columns.
```

## Tipos

| Tipo | Uso |
|---|---|
| `feat` | Nova funcionalidade |
| `fix` | Correção de defeito |
| `refactor` | Mudança estrutural sem alterar comportamento |
| `docs` | Documentação |
| `test` | Testes |
| `style` | Formatação |
| `perf` | Desempenho |
| `build` | Dependências e build |
| `ci` | Integração contínua |
| `chore` | Manutenção |
| `security` | Segurança |

## Escopos

`repo`, `architecture`, `decisions`, `planning`, `api`, `auth`, `users`,
`projects`, `datasets`, `storage`, `jobs`, `database`, `agents`,
`orchestrator`, `data-engineer`, `data-analyst`, `statistician`, `ml`,
`anomaly`, `visualization`, `reports`, `conversations`, `sse`, `ui`,
`design-system`, `docker`, `ci`, `observability`, `security`.

## Regras

1. Um commit = uma unidade lógica que compila e passa nos testes.
2. Proibido: mensagens genéricas (`update`, `changes`, `fix`), commits vazios,
   mudanças artificiais para aumentar contagem.
3. Nunca commitar `.env`, credenciais, datasets reais de usuários ou artefatos.
4. Funcionalidades importantes vêm com testes no mesmo commit ou no commit
   seguinte da mesma branch.

## Exemplos

```
feat(datasets): add CSV upload with signature validation
fix(agents): reject plans that reference unknown columns
test(orchestrator): cover cancellation during parallel tasks
security(storage): prevent path traversal in object keys
```
