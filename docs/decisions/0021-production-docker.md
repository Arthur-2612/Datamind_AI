# ADR-0021 — Docker de produção (Fase 8)

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-22)
- **Data:** 2026-12-22

## Contexto

A Fase 8 (backlog, itens 8.1 a 8.4) prepara o DataMind para rodar num
servidor de verdade, só com Docker (ADR-0002).

O que já existe desde a Fase 1:

- Imagens em vários estágios: o backend (`python:3.12-slim`) e o frontend
  (`node:22-alpine`, Next.js _standalone_) rodam com usuário próprio (uid
  10001), sem ferramentas de build.
- `docker-compose.yml` com PostgreSQL 16, Redis 7, `migrate`, `api` e
  `frontend`; só o frontend é publicado; healthchecks em todos;
  `restart: unless-stopped`; segredos obrigatórios (`POSTGRES_PASSWORD`,
  `JWT_SECRET_KEY`) vindos do `.env`.
- Na CI, o job "Docker Compose stack" sobe a stack e faz um teste de fumaça
  pelo frontend.

O que falta:

- **Endurecimento:** os containers podem escrever em todo o próprio sistema
  de arquivos, têm as _capabilities_ padrão do Docker e não têm limite de
  memória ou CPU. Um vazamento de memória numa análise pode derrubar o
  servidor inteiro.
- **HTTPS:** `COOKIE_SECURE=true` é o padrão, e o navegador só aceita esse
  cookie em HTTPS (ou em `localhost`). Fora do `localhost`, o login não
  funciona sem TLS, e não há nada no projeto que faça TLS.
- **Operação:** não há documentação de instalação, backup, restauração nem
  atualização.
- **Logs:** o driver `json-file` do Docker guarda os logs sem limite de
  tamanho.

Restrição importante: a API precisa continuar com **um processo só**. As
tarefas em segundo plano rodam dentro dela (ADR-0014), e ao ligar ela marca
como falho tudo o que estava em andamento (`fail_interrupted`). Com dois
processos, um que reinicia marcaria como falho o trabalho do outro.

Neste ambiente de desenvolvimento não há _daemon_ Docker; os containers só
podem ser verificados na CI do GitHub Actions.

> **Nota da implementação (2026-12-22):** foi possível ligar um _daemon_
> Docker no ambiente de desenvolvimento, e a stack de produção inteira foi
> testada nele antes da CI. As diferenças em relação ao texto abaixo estão em
> `docs/development/DEVELOPMENT_HISTORY.md` (Fase 8).

## Decisão

### 1. Um arquivo extra para produção

`docker-compose.prod.yml` é um _overlay_: completa o `docker-compose.yml`, que
continua servindo para testar a stack em casa.

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Isso evita manter dois arquivos quase iguais.

### 2. Endurecimento dos containers (8.1)

Em todos os serviços do overlay:

| Medida | O que faz |
|---|---|
| `read_only: true` | O sistema de arquivos do container não muda; só os volumes de dados e um `tmpfs` em `/tmp` aceitam escrita. Um invasor não consegue gravar arquivos novos na imagem. |
| `cap_drop: [ALL]` | Tira os poderes especiais do Linux. O PostgreSQL recebe de volta só os cinco de que precisa para trocar para o usuário `postgres` ao ligar (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID`, `SETUID`). |
| `security_opt: no-new-privileges` | Nenhum processo dentro do container ganha mais privilégio do que o pai. |
| `pids_limit` | Limita o número de processos, contra _fork bombs_. |

Ajustes necessários: `XDG_CACHE_HOME=/tmp/cache` na API (cache de fontes do
WeasyPrint), `tmpfs` em `/app/.next/cache` no frontend e em
`/var/run/postgresql` no PostgreSQL. `/dev/shm` continua disponível (o Docker
o monta à parte), e o processo isolado das ferramentas pesadas usa ele.

As imagens continuam com a versão principal fixa (`postgres:16-alpine`,
`redis:7-alpine`, `python:3.12-slim`, `node:22-alpine`). Fixar o _digest_
deixaria a atualização de segurança manual; fica documentado como opção.

### 3. Limites de recursos e logs (8.2)

Limites configuráveis pelo `.env`, com padrões para um servidor de **4 vCPUs
e 8 GB**. O benchmark da Fase 7 mediu pico de 3,2 GB numa análise com 5
milhões de linhas.

| Serviço | Memória | CPUs | Variáveis |
|---|---|---|---|
| `api` | 4 GB | 2 | `API_MEMORY_LIMIT`, `API_CPUS` |
| `postgres` | 1 GB | 1 | `POSTGRES_MEMORY_LIMIT`, `POSTGRES_CPUS` |
| `frontend` | 512 MB | 1 | `FRONTEND_MEMORY_LIMIT`, `FRONTEND_CPUS` |
| `redis` | 256 MB | 0,5 | `REDIS_MEMORY_LIMIT` |
| `migrate` | 512 MB | 1 | — |

O Redis ganha `maxmemory 128mb` com `allkeys-lru`. Ele só guarda contadores
de limite de uso; perder um contador só zera aquela janela.

A API continua com um processo (veja o Contexto). `HEAVY_TOOL_MEMORY_MB` (2
GB) precisa caber dentro de `API_MEMORY_LIMIT`; a documentação explica a
relação.

Logs: `json-file` com no máximo 5 arquivos de 10 MB por serviço.

### 4. HTTPS com Caddy

O overlay acrescenta o serviço `caddy` (`caddy:2-alpine`), o único publicado,
nas portas 80 e 443. Ele encaminha tudo para o frontend e cuida do
certificado:

- Com `DOMAIN=dados.exemplo.com` (o DNS apontando para o servidor), o Caddy
  obtém e renova sozinho um certificado do Let's Encrypt.
- Com `DOMAIN=localhost` (o padrão), usa um certificado da própria CA
  interna, para testar.

No overlay, o frontend deixa de ser publicado direto. Os certificados ficam
num volume (`caddy-data`), para não pedir um novo a cada reinício. O Caddy
também envia `Strict-Transport-Security` e redireciona HTTP para HTTPS.

### 5. Backup, restauração e atualização (8.3)

Dois scripts em `infrastructure/scripts/`:

- `backup.sh`: grava numa pasta com data e hora
  1. o banco, com `pg_dump --format=custom` (dentro do container do
     PostgreSQL, sem parar nada);
  2. o volume `storage`, num `.tar.gz`, com um container temporário que monta
     o volume só para leitura;
  3. um arquivo `SHA256SUMS` para conferir os dois.

  A ordem importa: o banco primeiro. Um arquivo novo enviado durante o backup
  pode aparecer no `.tar.gz` sem linha no banco (fica sobrando, sem efeito).
  O contrário, uma linha sem arquivo, não acontece, porque o upload grava o
  arquivo antes da linha.
- `restore.sh`: confere os `SHA256SUMS`, para a `api` e o `frontend`,
  recria o banco com `pg_restore --clean`, troca o conteúdo do volume
  `storage` e sobe tudo de novo. Pede confirmação, porque apaga os dados
  atuais.

O `.env` **não** entra no backup (tem segredos); a documentação manda
guardá-lo à parte. Sem o mesmo `JWT_SECRET_KEY`, só as sessões caem; os
dados continuam legíveis.

`docs/operations/` ganha:

- `deploy.md`: requisitos do servidor, `.env` (com permissão 600),
  primeiro início, DNS e HTTPS;
- `backup-restore.md`: os scripts, onde guardar as cópias e um teste de
  restauração;
- `upgrade.md`: atualizar (backup → `git pull` → `up -d --build`; o `migrate`
  roda sozinho antes da API) e voltar atrás (versão anterior + restaurar o
  backup, sem `alembic downgrade` em produção);
- `variables.md`: todas as variáveis, com padrão e quando mudar.

### 6. Teste da stack de produção na CI (8.4)

O job "Docker Compose stack" passa a subir **com o overlay**
(`DOMAIN=localhost`), e o teste de fumaça vai pelo Caddy em HTTPS (`curl
--cacert` com a CA interna do Caddy):

1. as páginas e `/health/ready` respondem; HTTP redireciona para HTTPS;
2. um cadastro de verdade cria uma conta;
3. `backup.sh` roda; os volumes são apagados; `restore.sh` roda;
4. o login com a conta criada no passo 2 funciona depois da restauração;
5. confere que os containers estão `read_only` e sem `root`
   (`docker inspect`).

## Alternativas consideradas

- **Um `docker-compose.prod.yml` completo, sem overlay.** Dois arquivos
  quase iguais saem de sincronia com o tempo.
- **Deixar o HTTPS com quem instala (nginx ou proxy externo).** Menos peças
  no projeto, mas o login não funciona sem HTTPS, então quem instala ficaria
  com a parte mais difícil. O Caddy resolve o certificado sozinho, com
  poucas linhas de configuração. Quem já tem um proxy pode continuar sem o
  Caddy; a documentação mostra como.
- **Vários processos na API (`--workers 4`).** Exigiria tirar as tarefas de
  dentro da API (um worker com fila, adiado na ADR-0014). Fora do escopo;
  com um processo, a API usa várias CPUs pelos processos das ferramentas
  pesadas e pelas _threads_ do pandas.
- **Docker secrets em vez do `.env`.** No Compose sem Swarm, os _secrets_
  são arquivos montados, e o app teria de ler variáveis `*_FILE`. O ganho é
  pequeno numa máquina só; o `.env` com permissão 600 é mais simples.
- **Backup com o serviço parado.** Mais simples de raciocinar, mas tira o
  sistema do ar. A ordem banco → arquivos já garante uma cópia coerente.
- **Kubernetes ou Swarm.** Fora do escopo (ADR-0002: uma máquina com
  Compose).

## Consequências

- **Positivas:** containers sem escrita nem poderes extras; uma análise
  pesada não derruba o servidor; HTTPS automático, sem o qual o login não
  funciona fora do `localhost`; backup e restauração testados de verdade na
  CI a cada push.
- **Negativas:** mais um serviço (Caddy) e mais um volume; os limites de
  memória podem matar uma análise muito grande (o container reinicia e a
  análise vira `failed`, como em qualquer interrupção); quem precisar de
  mais ajusta `API_MEMORY_LIMIT`.
- **Riscos:** o Let's Encrypt só funciona com o domínio apontando para o
  servidor e as portas 80 e 443 abertas, e isso não dá para testar na CI (lá
  usamos a CA interna). Como aqui não há Docker, todos os erros de container
  aparecem só na CI.

### Branches previstas

1. `docs/adr-0021-production-docker` (esta ADR);
2. `feature/production-docker`: overlay, endurecimento, limites, logs e
   Caddy;
3. `feature/backup-restore`: os dois scripts;
4. `ci/production-stack`: o job da CI com o overlay, a restauração e a
   inspeção dos containers;
5. `docs/operations`: `docs/operations/`, guia `docs/aprendizado/fase-8.md`,
   README e DEVELOPMENT_HISTORY.
