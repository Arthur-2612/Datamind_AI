# Git workflow

Git Flow simplificado.

## Branches

| Branch | Origem | Destino | Uso |
|---|---|---|---|
| `main` | — | — | Versão estável e validada. Recebe apenas merges de `develop` ao fim de cada fase, com tag `v0.N.0`. Nunca recebe commits diretos nem force push. |
| `develop` | `main` | `main` | Integração contínua do desenvolvimento. |
| `feature/<nome>` | `develop` | `develop` | Nova funcionalidade (`feature/dataset-upload`). |
| `fix/<nome>` | `develop` | `develop` | Correção (`fix/dataset-validation`). |
| `refactor/<nome>` | `develop` | `develop` | Refatoração sem mudança de comportamento. |
| `docs/<nome>` | `develop` | `develop` | Documentação. |
| `test/<nome>` | `develop` | `develop` | Testes. |
| `security/<nome>`, `perf/<nome>`, `ci/<nome>` | `develop` | `develop` | Segurança, desempenho, integração contínua. |

## Ciclo de uma funcionalidade

```bash
git switch develop && git pull
git switch -c feature/dataset-upload
# commits pequenos e lógicos, testes junto com o código
git push -u origin feature/dataset-upload
# testes verdes → merge em develop
git switch develop
git merge --no-ff feature/dataset-upload
git push
```

- Merge com `--no-ff` para preservar o agrupamento da funcionalidade no histórico.
- Rebase só em branches próprias e ainda não integradas.
- Branches integradas podem ser apagadas do remoto após o merge.

## Fim de fase

```bash
git switch main
git merge --no-ff develop -m "chore(release): integrate phase N"
git tag -a v0.N.0 -m "Phase N: <entregável>"
git push origin main --tags
```

## Verificação

```bash
git rev-list --count HEAD
git log --oneline --decorate --graph
```
