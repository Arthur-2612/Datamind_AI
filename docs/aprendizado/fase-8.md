# Fase 8 — Docker de produção

Até aqui, `docker compose up` ligava o sistema para **testar**. A Fase 8
prepara para ligar num servidor de verdade, aberto na internet, onde pessoas
guardam dados de verdade. Três perguntas guiam a fase:

1. Se alguém invadir um container, o que ele consegue fazer?
2. Se uma análise enorme comer toda a memória, o servidor cai?
3. Se o disco morrer, os dados voltam?

| O quê                         | Para quê                                          | Onde                                     |
| ----------------------------- | ------------------------------------------------- | ---------------------------------------- |
| **Complemento de produção**   | containers trancados e com limites                | `docker-compose.prod.yml`                |
| **Caddy**                     | HTTPS com certificado automático                  | `infrastructure/caddy/Caddyfile`         |
| **Backup e restauração**      | copiar e devolver o banco e os arquivos           | `infrastructure/scripts/backup.sh`, `restore.sh` |
| **Teste de fumaça**           | conferir o site depois de instalar                | `infrastructure/scripts/smoke-test.sh`   |
| **Teste na CI**               | tudo isso testado a cada push                     | `.github/workflows/ci.yml` (job Docker)  |
| **Manual de operação**        | instalar, fazer backup, atualizar                 | `docs/operations/`                       |

A decisão está em `docs/decisions/0021-production-docker.md`.

---

## 1. Um arquivo que completa o outro

O Compose aceita vários arquivos de uma vez. O segundo **completa** o
primeiro: o que ele não menciona continua igual; o que ele menciona é
somado ou trocado.

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Por que não um arquivo de produção inteiro? Porque dois arquivos quase
iguais acabam diferentes: alguém muda a imagem num e esquece do outro. Com o
complemento, o `docker-compose.prod.yml` só tem o que **muda** em produção.

Para não digitar os dois `-f` toda vez, o `.env` pode ter:

```
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
```

### Âncoras do YAML: escrever uma vez, usar em todo lugar

Todos os serviços recebem as mesmas regras de segurança. Em vez de copiar,
o arquivo dá um nome a elas (`&hardening`) e cola onde precisa (`<<:
*hardening`):

```yaml
x-hardening: &hardening
  read_only: true
  cap_drop: [ALL]

services:
  api:
    <<: *hardening      # "cole aqui tudo de hardening"
```

O `x-` no começo diz ao Compose que aquilo não é um serviço, só um pedaço
reutilizável.

---

## 2. Trancar os containers

### `read_only`: ninguém troca o programa

Um container normal pode escrever em qualquer pasta dele. Um invasor que
consiga rodar um comando lá dentro poderia trocar um arquivo do programa e
esperar. Com `read_only: true`, o sistema de arquivos do container não muda.

Mas programas precisam escrever **algum** lugar. Por isso:

- os **volumes** (`storage`, `postgres-data`) aceitam escrita: são os dados;
- o `/tmp` vira um **tmpfs**, uma pasta que fica só na memória e some quando
  o container para.

Foi preciso descobrir onde cada programa escreve. O WeasyPrint (que gera os
PDFs) guarda um cache de fontes na pasta do usuário; a variável
`XDG_CACHE_HOME=/tmp/cache` manda ele usar o `/tmp`. O Next.js escreve em
`/app/.next/cache`, que também virou tmpfs.

### Capabilities: os poderes do root, um a um

No Linux, o root não é um poder só. Ele é uma lista de uns 40
**capabilities**: mudar o dono de um arquivo (`CHOWN`), abrir portas abaixo
de 1024 (`NET_BIND_SERVICE`), trocar de usuário (`SETUID`)...

`cap_drop: [ALL]` tira todos. Depois, cada serviço ganha de volta só o que
precisa:

- **PostgreSQL**: o programa de início roda como root para arrumar a pasta
  de dados e então troca para o usuário `postgres`. Para isso precisa de
  cinco capabilities (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID`,
  `SETUID`).
- **Caddy**: só `NET_BIND_SERVICE`, para abrir as portas 80 e 443.
- **API, frontend, Redis**: nenhuma, porque já começam com um usuário comum
  (o Redis ganhou `user: redis` para isso).

E `no-new-privileges` impede que um programa ganhe poderes no meio do
caminho (por exemplo, com um arquivo `setuid`).

---

## 3. Limites: um container não derruba os outros

Sem limite, uma análise de um arquivo gigante pode usar toda a memória do
servidor. O Linux então começa a matar processos, e pode escolher o banco.

```yaml
deploy:
  resources:
    limits:
      memory: ${API_MEMORY_LIMIT:-4g}
      cpus: "${API_CPUS:-2}"
      pids: 256
```

- `memory`: passou disso, só **aquele** container é encerrado. O `restart:
  unless-stopped` o liga de novo, e a análise interrompida aparece como
  `failed` (a API marca isso ao ligar desde a Fase 3).
- `cpus`: no máximo 2 núcleos, para sobrar para o resto.
- `pids`: no máximo 256 processos. Protege contra um programa que se
  multiplica sem parar.

O `${API_MEMORY_LIMIT:-4g}` quer dizer: use a variável do `.env`; se não
existir, `4g`.

### Logs que não enchem o disco

Por padrão o Docker guarda o log de cada container num arquivo que só
cresce. Em meses, enche o disco. O complemento limita a 5 arquivos de 10 MB:
quando o quinto enche, o mais antigo é apagado.

---

## 4. HTTPS com o Caddy

O login usa cookies `Secure`, que o navegador só envia por HTTPS. Então,
fora do `localhost`, **sem HTTPS o login não funciona**.

HTTPS precisa de um **certificado**: um documento assinado por uma
autoridade (CA) dizendo "este servidor é mesmo `dados.exemplo.com`". O
**Let's Encrypt** dá certificados de graça, mas exige provar que o domínio
é seu e renovar a cada 90 dias.

O **Caddy** faz isso sozinho. O `Caddyfile` inteiro cabe numa tela:

```
{$DOMAIN} {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy frontend:3000
}
```

- `{$DOMAIN}`: o nome do site, lido do `.env`. Com um domínio de verdade,
  o Caddy pede o certificado ao Let's Encrypt. Com `localhost`, usa uma CA
  própria (o navegador desconfia, mas serve para testes).
- `reverse_proxy frontend:3000`: tudo o que chega é repassado ao frontend.
  Por isso o frontend não é mais publicado: só o Caddy fala com a internet.
- `Strict-Transport-Security`: diz ao navegador "durante um ano, só me
  acesse por HTTPS", mesmo que a pessoa digite `http://`.
- `flush_interval -1`: repassa cada evento ao vivo das análises na hora, sem
  esperar juntar um pacote.

### O endereço de quem acessa

Os limites de uso e a auditoria guardam o IP de quem fez o pedido. Atrás de
proxies, esse IP vem no cabeçalho `X-Forwarded-For`. O problema: o
**cliente** também pode mandar esse cabeçalho, inventando um IP. O Caddy
descarta o que o cliente mandou e escreve o endereço real. A CI confere
isso: faz login mandando `X-Forwarded-For: 203.0.113.9` e verifica que a
sessão guardou outro endereço.

---

## 5. Backup: o que copiar e em que ordem

Os dados estão em dois lugares: o **banco** (contas, projetos, resultados) e
o volume **storage** (os arquivos enviados e os modelos). Um backup só do
banco teria datasets sem arquivo.

```bash
infrastructure/scripts/backup.sh
```

1. **Banco** com `pg_dump --format=custom`: um arquivo compacto que o
   `pg_restore` sabe ler. O `pg_dump` tira uma "foto" coerente do banco
   mesmo com o sistema ligado.
2. **Arquivos** com `tar -czf`: um container temporário com a imagem da API
   monta o volume e manda o `.tar.gz` pela saída padrão (`-`), que o script
   grava na pasta do backup.
3. **`SHA256SUMS`**: uma "impressão digital" de cada arquivo. Se um bit
   mudar, a impressão muda, e o `restore.sh` recusa o backup.

A ordem importa. Se um upload acontece no meio do backup:

- banco primeiro, arquivos depois → o arquivo novo entra no `.tar.gz`, mas a
  linha dele não está no banco. Fica um arquivo sobrando, sem efeito.
- arquivos primeiro, banco depois → a linha estaria no banco, mas o arquivo
  não. Um dataset quebrado. Por isso não é assim.

### `docker compose exec` e o `sh -c '...'`

```bash
docker compose exec -T postgres sh -c 'pg_dump --username="$POSTGRES_USER" ...' > database.dump
```

- `exec -T`: roda um comando dentro do container que já está ligado, sem
  terminal interativo (o `-T`), para a saída poder ir para um arquivo.
- As aspas **simples** fazem o `$POSTGRES_USER` ser lido **dentro** do
  container, onde a variável existe, e não no servidor.

### Restaurar

```bash
infrastructure/scripts/restore.sh backups/20261222T030000Z
```

O script confere as impressões digitais, pede que você digite `restore`,
para a API e o site, apaga e recria o banco, carrega o backup numa
**transação só** (se der erro no meio, nada fica pela metade), troca os
arquivos e liga tudo.

O `.env` não entra no backup de propósito: ele tem as senhas. Quem rouba o
backup leva os dados, mas não a chave de entrar no servidor. Guarde o `.env`
num cofre de senhas.

---

## 6. Testar tudo de verdade

"O backup funciona" só é verdade depois de uma restauração. A CI faz, a
cada push:

1. sobe a stack de produção com `DOMAIN=localhost`;
2. roda o `smoke-test.sh` por HTTPS;
3. confere com `docker inspect` que todos os containers estão `read_only`,
   sem capabilities e com limite de memória, e que a API e o frontend não
   rodam como root (`id -u` diferente de 0);
4. cria uma conta;
5. faz o backup, **apaga os volumes** (`docker compose down --volumes`),
   sobe vazio e restaura;
6. entra com a conta criada no passo 4.

Se o passo 6 passa, a conta só pode ter vindo do backup.

---

## Para praticar

1. Rode `docker compose -f docker-compose.yml -f docker-compose.prod.yml
   config` e procure o serviço `api`. Compare com o `docker-compose.yml`:
   o que o complemento acrescentou?
2. Com a stack de produção ligada, tente criar um arquivo dentro da API:
   `docker compose exec api touch /app/teste`. Por que falha? E
   `docker compose exec api touch /tmp/teste`?
3. Faça um backup, mude um byte do `storage.tar.gz`
   (`echo x >> storage.tar.gz`) e tente restaurar. O que o script diz?

O manual completo está em [`docs/operations/`](../operations/deploy.md).
