# Instalar em um servidor

Este guia põe o DataMind AI no ar numa máquina com Docker, com HTTPS de
verdade. A decisão por trás de cada peça está na
[ADR-0021](../decisions/0021-production-docker.md).

## O que é preciso

- Linux com Docker Engine e o plugin Compose v2 (`docker compose version`).
- Pelo menos 4 CPUs e 8 GB de RAM com os limites padrão (a API sozinha pode
  usar até 4 GB). Disco: os uploads, as versões dos datasets e os modelos
  ficam no volume `storage`; reserve espaço para eles e para os backups.
- Um domínio (ex.: `dados.exemplo.com`) com um registro DNS `A` (ou `AAAA`)
  apontando para o servidor.
- As portas **80** e **443** abertas para a internet. O Let's Encrypt usa a
  80 para conferir que o domínio é seu; o Caddy redireciona todo o resto
  para a 443.

## 1. Baixar o código

```bash
git clone https://github.com/arthur-2612/datamind_ai.git
```

```bash
cd datamind_ai
```

Use a versão publicada em `main`.

## 2. Criar o `.env`

```bash
cp .env.example .env
```

```bash
chmod 600 .env
```

O `chmod 600` deixa só o seu usuário ler o arquivo: ele guarda a senha do
banco e a chave que assina as sessões. Preencha no mínimo:

| Variável                        | Valor                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`             | uma senha longa e aleatória                                                              |
| `JWT_SECRET_KEY`                | 32+ caracteres aleatórios: `python3 -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `COMPOSE_FILE`                  | `docker-compose.yml:docker-compose.prod.yml` (tire o `#` da linha)                       |
| `DOMAIN`                        | o seu domínio, sem `https://`                                                            |

Com o `COMPOSE_FILE`, todo `docker compose` já usa o complemento de
produção, e os scripts de backup também. As demais variáveis estão em
[variables.md](variables.md); para recuperação de senha configure o SMTP, e
para as análises com agentes, o LLM.

Guarde uma cópia do `.env` fora do servidor (num cofre de senhas, por
exemplo). Ele **não** entra no backup.

## 3. Ligar

```bash
docker compose up -d --build --wait
```

A ordem é sempre a mesma: PostgreSQL e Redis, depois as migrations
(`migrate`), a API, o frontend e por último o Caddy. Na primeira vez o Caddy
pede o certificado ao Let's Encrypt, o que leva alguns segundos.

## 4. Conferir

```bash
infrastructure/scripts/smoke-test.sh https://dados.exemplo.com
```

O teste confere que HTTP vira HTTPS, que a página de login abre com os
cabeçalhos de segurança, que a API está pronta e que as páginas internas
pedem login. Depois abra o site e crie a primeira conta.

Se o certificado não sair, veja o log do Caddy:

```bash
docker compose logs caddy
```

As causas comuns são o DNS ainda não apontar para o servidor ou a porta 80
estar fechada.

## Testar na própria máquina

Com `DOMAIN=localhost` (o padrão), o Caddy usa um certificado da própria
CA interna. O navegador avisa que não confia nele; para os testes por linha
de comando, copie a CA e passe para o teste de fumaça:

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt caddy-root.crt
```

```bash
infrastructure/scripts/smoke-test.sh https://localhost caddy-root.crt
```

## O que o complemento de produção muda

- **Containers só de leitura**: só os volumes e o `/tmp` (em memória)
  aceitam escrita, então um invasor não consegue trocar o programa.
- **Sem poderes extras do Linux** (`cap_drop: ALL`, `no-new-privileges`); o
  PostgreSQL recebe só os cinco de que o entrypoint precisa e o Caddy só o
  de abrir as portas 80 e 443. A API e o frontend rodam com usuários sem
  privilégio (uid 10001); o Redis com o usuário `redis`.
- **Limites** de memória, CPU e processos por container. Se uma análise
  passar do limite de memória, o container reinicia e a análise fica
  `failed`, como em qualquer interrupção. Ajuste `API_MEMORY_LIMIT` se
  precisar.
- **Logs** com no máximo 5 arquivos de 10 MB por container
  (`docker compose logs api`).
- **Só o Caddy é publicado.** O frontend e a API ficam na rede interna do
  Compose; a API recebe pelo frontend o endereço real de quem acessa, e o
  Caddy descarta um `X-Forwarded-For` enviado pelo cliente, então os limites
  de uso e a auditoria não são enganados.

## Já tenho um proxy (nginx, Traefik)

Não use o complemento de produção ou tire dele o serviço `caddy` e publique
a porta do frontend (`FRONTEND_PORT`). O seu proxy precisa:

- servir HTTPS (os cookies de sessão são `Secure`);
- trocar o `X-Forwarded-For` pelo endereço real, sem repassar o do cliente;
- não guardar em buffer as respostas `text/event-stream` (eventos ao vivo
  das análises);
- ter `FRONTEND_BASE_URL` e `CORS_ORIGINS` no `.env` com o endereço público.

Próximos passos: [backup e restauração](backup-restore.md) e
[atualização](upgrade.md).
