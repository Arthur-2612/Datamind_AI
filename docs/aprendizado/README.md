# Guia do projeto para quem está começando

Este guia explica o DataMind AI do zero, sem supor que você já conhece os
termos. Leia na ordem. Sempre que aparecer um caminho como
`backend/app/main.py`, abra o arquivo e olhe enquanto lê.

**Começando agora?** Leia primeiro o [guia completo](guia-completo.md): ele segue o
caminho de um clique pelo frontend, pelo backend e pelo banco, e explica cada
proteção de segurança com exemplos simples.

**Quer ler o código de verdade?** O guia [lendo o código, função por
função](guia-codigo-simplificado.md) senta do seu lado e explica as funções
mais importantes linha por linha, com exercícios e respostas.

Os capítulos de cada fase ficam nesta pasta:

- [Fase 1: login, banco de dados e a estrutura do sistema](#parte-1--a-visão-geral) (este arquivo)
- [Fase 2: projetos e envio de planilhas](fase-2.md)
- [Fase 3: análises com agentes](fase-3.md)
- [Fase 4: especialistas (estatística, anomalias, machine learning, gráficos e relatório)](fase-4.md)
- [Fase 5: execução ao vivo, workspace, plano, linha do tempo, monitoramento e histórico](fase-5.md)
- [Fase 6: relatórios em PDF e CSV, registro de modelos, previsões e comparação](fase-6.md)
- [Fase 7: segurança, limites, custo do LLM, retenção, avaliação dos agentes e desempenho](fase-7.md)
- [Limpeza de dados e versões do dataset (ADR-0020)](limpeza.md)
- [Fase 8: Docker de produção, HTTPS, backup e restauração](fase-8.md)
- [A identidade visual: o campo de dados, as cores e o movimento (ADR-0023)](design.md)
- [O site em português e em inglês (ADR-0022)](idiomas.md)
- [A demonstração grátis: arquivos no banco, convite e limites medidos (ADR-0024)](demonstracao.md)

---

## Parte 1 — A visão geral

### O que o sistema faz, em uma frase

A pessoa envia uma planilha, faz perguntas sobre ela e o sistema responde com
números calculados de verdade (não inventados), gráficos e relatórios.

### As peças e como elas conversam

Pense num restaurante:

```
Cliente (navegador)
   │  pede pelo cardápio
   ▼
Garçom (frontend, Next.js)        → a parte que você vê: telas, botões
   │  leva o pedido para a cozinha
   ▼
Cozinha (backend/API, FastAPI)    → as regras: quem pode o quê, cálculos
   │  pega ingredientes
   ▼
Despensa (PostgreSQL)             → o banco de dados: guarda tudo de forma permanente
Bancada (Redis)                   → memória rápida e temporária (ex.: contar tentativas de login)
```

- **Frontend** (`frontend/`): o site. Mostra as telas e manda pedidos para a API.
- **Backend / API** (`backend/`): o programa em Python que recebe os pedidos,
  confere se a pessoa tem permissão, lê e grava no banco e responde.
- **PostgreSQL**: o banco de dados. Se o servidor desligar, os dados continuam lá.
- **Redis**: um "rascunho" muito rápido. O que fica nele pode sumir sem prejuízo.

### O que é uma API

API é um "cardápio" de pedidos que o backend aceita. Cada pedido tem um
**método** e um **endereço**:

| Pedido | Significa |
|---|---|
| `POST /api/v1/auth/login` | "Quero entrar" (envia e-mail e senha) |
| `GET /api/v1/auth/me` | "Quem sou eu?" |
| `GET /api/v1/projects` | "Liste meus projetos" (Fase 2) |

- `GET` = buscar, `POST` = criar/enviar, `PATCH` = alterar, `DELETE` = apagar.
- Os dados vão e voltam em **JSON**, um texto parecido com um dicionário do
  Python: `{"email": "ana@exemplo.com", "password": "..."}`.
- A resposta vem com um **código de status**: `200` deu certo, `201` criado,
  `401` não está logado, `404` não encontrado, `422` dados inválidos.

Com a API rodando, abra `http://localhost:8000/api/v1/docs`: é uma página que
lista todos os pedidos e deixa você testá-los no navegador.

---

## Parte 2 — As pastas

```
Datamind_AI/
├── backend/            API em Python
│   ├── app/
│   │   ├── main.py     ponto de partida: monta a aplicação
│   │   ├── api/        os "endereços" (rotas) da API
│   │   ├── services/   as regras de negócio (ex.: como fazer login)
│   │   ├── repositories/ consultas ao banco
│   │   ├── models/     as tabelas do banco, escritas como classes Python
│   │   ├── schemas/    o formato dos dados que entram e saem (validação)
│   │   ├── core/       configurações, segurança, logs, erros
│   │   └── database/   conexão com o banco
│   ├── migrations/     histórico de mudanças nas tabelas
│   └── tests/          testes automáticos
├── frontend/           site em Next.js (TypeScript + React)
│   └── src/
│       ├── app/        as páginas (cada pasta vira uma URL)
│       ├── components/ peças de tela reutilizáveis (botão, tabela...)
│       ├── features/   código de cada funcionalidade (login, projetos...)
│       └── services/   como o site conversa com a API
├── docs/               documentação (você está aqui)
├── docker-compose.yml  liga tudo com um comando
└── .github/workflows/  testes automáticos no GitHub (CI)
```

### Por que o backend tem tantas camadas?

Cada camada tem **uma** responsabilidade. Isso facilita achar as coisas e
testar cada parte separada. O caminho de um pedido é sempre o mesmo:

```
rota (api/)  →  serviço (services/)  →  repositório (repositories/)  →  banco
  "recebe"        "decide"                "busca/grava"
```

Comparando com a faculdade: a rota é como o `main()` que lê a entrada, o
serviço é a função com a lógica, e o repositório é a função que acessa o
arquivo/banco.

---

## Parte 3 — Acompanhando um login de ponta a ponta

1. **Tela.** Você digita e-mail e senha em
   `frontend/src/features/auth/components/login-form.tsx`. Antes de enviar,
   o próprio site confere se o e-mail tem formato válido
   (`frontend/src/features/auth/schemas.ts`).
2. **Pedido.** O site envia `POST /api/v1/auth/login` com um JSON.
3. **Rota.** A API recebe em `backend/app/api/v1/auth.py`, na função `login`.
   O FastAPI já valida o JSON usando `LoginRequest`
   (`backend/app/schemas/auth.py`): se faltar a senha, responde `422`
   sozinho.
4. **Serviço.** A rota chama `AuthService.login`
   (`backend/app/services/auth.py`), que:
   - busca o usuário pelo e-mail (repositório em `backend/app/repositories/users.py`);
   - compara a senha digitada com o **hash** guardado (veja abaixo);
   - cria uma **sessão** no banco e gera os **tokens**.
5. **Resposta.** A API devolve os dados do usuário e grava **cookies** no
   navegador. Daí em diante, todo pedido leva esses cookies e a API sabe quem
   você é.

### Conceitos que apareceram

**Hash de senha.** A senha nunca é guardada como texto. Guardamos o resultado
de uma função "só de ida" (Argon2): dá para conferir se a senha digitada gera
o mesmo resultado, mas não dá para voltar do hash para a senha. Se o banco
vazar, as senhas não vazam junto. Código: `backend/app/core/security.py`.

**Token (JWT).** É um "crachá" assinado pela API dizendo "este é o usuário X,
válido até tal hora". Ninguém consegue falsificar porque não tem a chave
secreta (`JWT_SECRET_KEY`). Ele vale só 15 minutos; depois o site pede um
novo automaticamente usando outro token, o de **renovação** (refresh), que
vale 30 dias.

**Cookie.** Um pequeno dado que o navegador guarda e reenvia sozinho para o
mesmo site. Os nossos são `httpOnly`: o JavaScript da página não consegue
lê-los, então um script malicioso não rouba o crachá.

**CSRF.** Um ataque em que *outro* site tenta fazer seu navegador enviar um
pedido para o nosso (aproveitando seus cookies). A defesa: o site legítimo
manda junto um código (`X-CSRF-Token`) que só ele consegue ler. Código:
`verify_csrf` em `backend/app/api/deps.py`.

**Rate limiting.** Limite de tentativas: no máximo 10 logins por minuto por
IP, para dificultar quem tenta adivinhar senhas. Usa o Redis para contar.
Código: `backend/app/infrastructure/rate_limit.py`.

**Isolamento por dono.** Toda busca filtra pelo usuário logado. Se você tentar
abrir algo de outra pessoa, a API responde `404` ("não existe"), e não `403`
("existe, mas é proibido"), para não revelar nem que existe.

---

## Parte 4 — Banco de dados

### Tabelas como classes

Em `backend/app/models/user.py` a classe `User` **é** a tabela `users`. Cada
atributo é uma coluna. Isso se chama **ORM** (SQLAlchemy): você escreve
Python e ele gera o SQL.

```python
class User(Base):
    __tablename__ = "users"
    name: Mapped[str]          # coluna "name", texto, obrigatória
    email: Mapped[str]
```

### Migrations

Uma migration é um arquivo que descreve uma mudança nas tabelas ("crie a
tabela X", "adicione a coluna Y"). Elas ficam em `backend/migrations/versions/`
e são aplicadas em ordem com:

```bash
uv run alembic upgrade head
```

É como o histórico de commits do Git, só que para a estrutura do banco.

### `async` e `await`

Você vai ver `async def` e `await` em quase todo o backend. Quando o código
espera o banco responder, em vez de ficar parado ele atende outro pedido
enquanto isso. Regra prática: **se uma função é `async`, chame-a com
`await`**. O resto é Python normal.

---

## Parte 5 — Frontend

- **React**: a tela é montada com **componentes**, funções que devolvem
  "HTML". Exemplo simples: `frontend/src/components/states/empty-state.tsx`.
- **Next.js**: organiza as páginas pelas pastas. A pasta
  `src/app/(auth)/login/` vira a página `/login`. Pastas entre parênteses só
  agrupam e não aparecem na URL.
- **TypeScript**: JavaScript com tipos, como em Java/C#. O editor avisa antes
  de você rodar se passou um número onde era texto.
- **Tailwind**: estilos escritos direto nas classes: `className="px-4 text-sm"`
  significa "espaçamento horizontal 4, texto pequeno".
- **TanStack Query** (`useQuery`): busca dados da API e cuida sozinho de
  "carregando", "erro" e "guardar em cache". Exemplo:
  `useCurrentUser` em `frontend/src/features/auth/api.ts`.
- **Tipos gerados**: `frontend/src/types/api.d.ts` é gerado a partir da API.
  Se a API mudar, rode `pnpm generate:api` e o TypeScript mostra o que
  quebrou no site.

---

## Parte 6 — Testes

Testes são programas que conferem se o programa funciona.

| Tipo | O que testa | Onde |
|---|---|---|
| Unitário | Uma função isolada | `backend/tests/unit/`, arquivos `*.test.ts` |
| Integração | API + banco de verdade juntos | `backend/tests/integration/` |
| End-to-end (E2E) | Um robô usa o site num navegador | `frontend/e2e/` |

Um teste segue o padrão **preparar → agir → conferir**:

```python
# Exemplo simplificado do estilo dos testes do projeto
async def test_login_with_wrong_password(api):
    await register(api, email="ana@example.com")            # preparar
    response = await api.post("/api/v1/auth/login",          # agir
                              json={"email": "ana@example.com", "password": "errada"})
    assert response.status_code == 401                       # conferir
```

Rodando: `uv run pytest` (em `backend/`) e `pnpm test` (em `frontend/`).

---

## Parte 7 — Ferramentas em volta do código

- **Docker**: empacota cada peça (API, site, banco) numa "caixa" que roda igual
  em qualquer computador. `docker compose up` liga todas as caixas juntas,
  na ordem certa.
- **CI (GitHub Actions)**: a cada envio para o GitHub, um computador do GitHub
  roda todos os testes. Se algo quebrar, aparece um ❌ no commit. Arquivo:
  `.github/workflows/ci.yml`.
- **Git Flow**: `main` guarda versões prontas, `develop` junta o trabalho em
  andamento, e cada funcionalidade nasce num ramo `feature/...` que depois é
  mesclado na `develop`.
- **Ruff / ESLint**: conferem estilo e erros comuns. **MyPy / tsc**: conferem
  tipos. **Prettier / ruff format**: formatam o código automaticamente.

---

## Parte 8 — Por onde começar a ler o código

1. `backend/app/main.py`: veja como a aplicação é montada.
2. `backend/app/api/v1/system.py`: a rota mais simples do projeto.
3. `backend/app/api/v1/projects.py` (Fase 2): um CRUD completo e comentado
   em português, o melhor exemplo para estudar.
4. `frontend/src/app/(auth)/login/page.tsx` → `login-form.tsx`: uma tela inteira.

Dica: não tente entender tudo de uma vez. Escolha **um** pedido (por exemplo,
"criar projeto") e siga o caminho dele da tela até o banco.

## Glossário rápido

| Termo | Em uma linha |
|---|---|
| Endpoint / rota | Um endereço da API que aceita um tipo de pedido |
| JSON | Formato de texto para trocar dados, parecido com dicionário Python |
| ORM | Biblioteca que transforma classes Python em tabelas SQL |
| Migration | Arquivo que muda a estrutura do banco, aplicado em ordem |
| Hash | Resultado de uma função "só de ida", usado para senhas |
| Token / JWT | Crachá assinado que prova quem você é |
| Cookie | Dado que o navegador guarda e reenvia sozinho |
| CSRF | Ataque de outro site usando seus cookies; bloqueado com um código extra |
| Schema (Pydantic/Zod) | Descrição do formato esperado dos dados, usada para validar |
| Componente | Pedaço de tela reutilizável no React |
| Hook (`useAlgo`) | Função do React que guarda estado ou busca dados |
| CI | Testes rodando automaticamente a cada envio |
| Container | "Caixa" do Docker com um programa e tudo que ele precisa |
