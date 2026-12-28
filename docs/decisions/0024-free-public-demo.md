# ADR-0024 — Demonstração pública grátis: Vercel, Render e Neon

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-27, com o banco no Neon e o cadastro por código de convite)
- **Data:** 2026-12-27

## Contexto

O dono do projeto quer um link público para mostrar o DataMind, sem pagar
nada: o frontend na Vercel, a API no Render e a chave do Google AI Studio.

A ADR-0002 definiu que o projeto é entregue só com Docker, num servidor. Isso
**continua valendo** para o uso de verdade. Esta decisão acrescenta um segundo
destino, só para demonstração, com dados fictícios.

### O que os planos grátis permitem

Consultado em 2026-12-27:

| Serviço | Limite | Fonte |
|---|---|---|
| Render, API | 512 MB de memória e 0,1 de processador | [Render](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) |
| Render, API | dorme após 15 minutos sem visitas, leva cerca de 1 minuto para acordar e **perde os arquivos do disco** | [Render](https://render.com/docs/free) |
| Render, PostgreSQL | o banco grátis **expira em 30 dias** | [Render](https://render.com/docs/free) |
| Render, API | não envia e-mail por SMTP | [Render](https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports) |
| Neon, PostgreSQL | 1 GB por projeto, 100 horas de computação por mês, sem data para expirar | [Neon](https://neon.com/docs/introduction/plans) |
| Vercel | espera até 120 s por uma resposta da API | [Vercel](https://vercel.com/docs/limits) |
| Gemini, cota grátis | o Google pode usar o que é enviado, e pessoas podem ler | [Google](https://ai.google.dev/gemini-api/terms) |

### O que foi medido

A API rodou no ambiente de desenvolvimento, sem chave de IA, presa a 512 MB e
0,1 de processador. É uma simulação: o Render pode se comportar um pouco
diferente.

| Situação | Tempo | Pico de memória |
|---|---:|---:|
| Criar ou conferir as tabelas | 8 s | |
| Ligar até responder | 28 s | 206 MB |
| Enviar 20 mil linhas | 1,5 s | 237 MB |
| Análise exploratória, 20 mil linhas | 2,3 s | 258 MB |
| Anomalias, 5 mil linhas | 34 s | 407 MB |
| Anomalias, 20 mil linhas | 49 s | **584 MB** |
| Treinar modelos, 1.200 linhas | 38 s | 374 MB |
| Treinar modelos, 5 mil linhas | **parou no limite de 300 s** | 441 MB |
| Treinar modelos, 20 mil linhas | 281 s | **697 MB** |

Essas rodadas correram ao mesmo tempo e dividiram bibliotecas na memória, então
servem para comparar tamanhos, não como valor exato. Por isso a configuração
proposta abaixo foi testada sozinha na máquina, com 20 mil linhas:

| Situação, com os limites da demonstração | Tempo | Memória fixa |
|---|---:|---:|
| Ligar até responder | 32 s | |
| Análise exploratória | 3 s | 233 MB |
| Testes estatísticos | 3 s | 237 MB |
| Anomalias | 38 s | 397 MB |
| Treinar modelos | 69 s | 406 MB |

"Memória fixa" é a que o sistema não consegue liberar. O resto é cache de
arquivos: ele encheu os 512 MB, foi liberado quando preciso, e nada foi
encerrado. Sobram cerca de 100 MB de folga. Falta medir a geração de PDF e duas
pessoas usando ao mesmo tempo; isso entra na implementação.

### O que quebra se publicarmos o código como está

1. **Arquivos somem.** Planilhas e modelos ficam em disco (`LocalStorage`).
   Depois do primeiro sono, o banco lista um dataset cujo arquivo não existe.
2. **O banco não conecta.** O código espera `postgresql+asyncpg://`. Os
   serviços entregam `postgresql://...?sslmode=require`, e as duas diferenças
   dão erro (testado).
3. **As tabelas não são criadas.** Quem faz isso hoje é o serviço `migrate` do
   Compose, que não existe no Render.
4. **Qualquer pessoa gasta a cota da IA.** O cadastro é aberto, e os limites
   são por usuário e por análise, não um total.
5. **A API fica exposta.** A ADR-0021 conta com a API numa rede interna. No
   Render ela tem endereço público, e quem falar direto com ela pode inventar
   o próprio IP e escapar do limite de tentativas de login.
6. **A primeira visita parece travada**, sem nada na tela explicar a espera.

## Decisão

### 1. Quem fica onde

```text
navegador ──► Vercel (Next.js) ──► Render (API em Docker) ──► Neon (PostgreSQL)
                                          ├──► Render Key Value (Redis: limites)
                                          └──► Gemini (chave do AI Studio)
```

O navegador só conversa com a Vercel, que repassa `/api` para o Render. Por
isso o login por cookies continua igual, sem abrir o CORS. A chave do Gemini
fica só no Render.

O banco fica no **Neon** porque o do Render expira em 30 dias e o link pode
continuar no LinkedIn por mais tempo.

### 2. Uma cópia dos arquivos no banco

- Nova tabela `stored_files` (chave, conteúdo, tamanho e data).
- Nova opção `STORAGE_BACKEND`: `local` (o padrão, sem mudança no Docker) ou
  `database`.
- Com `database`, cada arquivo gravado também vai para a tabela. Antes de ler,
  se o arquivo não estiver no disco, a API o traz de volta. O disco vira só um
  cache, que pode sumir sem problema.
- Excluir um dataset ou rodar a retenção apaga também a cópia do banco.
- `STORAGE_MAX_TOTAL_BYTES` limita o total (700 MB na demonstração), para não
  encher o banco. Ao chegar no limite, o envio é recusado com uma mensagem
  clara.

Guardar arquivos no PostgreSQL não é ideal para volumes grandes. Aqui são
arquivos de até 5 MB, e evita mais uma conta, uma chave e uma biblioteca.

### 3. Código de convite no cadastro

- Nova variável `REGISTRATION_CODE`. Vazia (o padrão), o cadastro continua
  aberto, como hoje.
- Preenchida, a tela de cadastro mostra o campo "Código de convite", e a API
  recusa quem não tiver o código certo.
- Para fechar a porta, basta trocar o valor no Render. As contas já criadas
  continuam valendo.

### 4. Só a Vercel fala com a API

- Nova variável `ORIGIN_SECRET`, com o mesmo valor na Vercel e no Render.
- A Vercel coloca o segredo num cabeçalho de cada pedido
  ([recurso documentado](https://vercel.com/docs/routing/rewrites)), e a API
  recusa pedidos sem ele. Só `/health` fica aberto, porque o Render precisa
  dele para saber se a API está viva.
- Com isso, o IP do visitante que a Vercel informa volta a ser confiável, e o
  limite de tentativas de login funciona por pessoa.

### 5. Ligar no Render

- `DATABASE_URL` passa a aceitar o endereço como o Neon entrega: a API troca o
  prefixo e, quando a conexão exige TLS, confere também o certificado.
- Um comando de partida cria as tabelas, liga a API e usa a porta do Render.
  Continua **um processo só** (ADR-0014).
- `render.yaml` descreve a API e o Redis. Os segredos ficam marcados para
  preencher no painel, nunca no arquivo.
- `frontend/vercel.json` guarda só a regra do cabeçalho. O build na Vercel
  falha com uma mensagem clara se faltar `API_INTERNAL_URL`.

### 6. Limites da demonstração

Só valores no `render.yaml`; os padrões do projeto não mudam.

| Variável | Valor | Motivo |
|---|---|---|
| `UPLOAD_MAX_BYTES` | 5 MB | cabe no banco e na memória |
| `XLSX_MAX_UNPACKED_BYTES` | 50 MB | mesma razão, para Excel |
| `DATASET_MAX_ROWS` | 20.000 | testado |
| `DATASET_MAX_COLUMNS` | 50 | menos memória por análise |
| `DATASET_MAX_VERSIONS` | 5 | menos espaço no banco |
| `HEAVY_TOOL_MAX_ROWS` | 1.500 | o treino cabe nos 300 s e nos 512 MB |
| `MALLOC_ARENA_MAX` | 2 | faz o Python guardar menos memória de sobra |
| `RATE_LIMIT_ANALYSES_PER_HOUR` | 10 | divide a máquina entre os visitantes |
| `LLM_REQUESTS_PER_MINUTE` | 5 | cota grátis do Gemini |

Acima de 1.500 linhas, a busca de anomalias e o treino usam uma amostra, e o
resultado já avisa isso. As outras análises usam todas as linhas.

### 7. Avisos na tela

- `DEMO_MODE=true` mostra uma faixa no topo: "Demonstração: use só dados
  fictícios. Eles podem ser apagados, e o Google pode ler o que a IA recebe."
- Se a API demorar mais de 3 segundos para responder, a tela avisa: "Acordando
  o servidor. Isso leva cerca de 1 minuto."

Os textos saem em português e em inglês (ADR-0022).

### 8. Quem faz o quê

| No projeto | O dono do projeto |
|---|---|
| Código, testes, `render.yaml`, `vercel.json` | Criar as contas na Vercel, no Render e no Neon |
| Guia passo a passo em `docs/operations/demo.md` | Colar as chaves e os segredos nos painéis |
| Teste de fumaça depois de publicado | Escolher o código de convite |

## Alternativas consideradas

- **Aceitar que os arquivos somem.** Menos código, mas quem voltasse no dia
  seguinte acharia a conta vazia ou quebrada.
- **Guardar os arquivos num serviço próprio (S3, R2).** É o certo para volumes
  grandes. Pede mais uma conta, uma chave e uma biblioteca.
- **PostgreSQL do Render.** Uma conta a menos, mas expira em 30 dias.
- **Render pago.** A partir de US$ 25 por mês para 2 GB, mais disco e banco.
  Resolve memória e arquivos sem mudar o código do armazenamento. Fica para
  quando houver uso de verdade.
- **Hugging Face Spaces.** Teria mais memória, mas hoje
  [pede assinatura](https://huggingface.co/docs/hub/en/spaces-gpus) para
  rodar Docker.
- **Conta de visitante compartilhada, sem cadastro.** Mais fácil para quem
  visita, mas uma pessoa veria e apagaria os dados da outra.

## Consequências

**Positivas**

- Link público sem custo, com o mesmo código do Docker.
- Tudo o que é novo vem desligado; a instalação com Docker não muda.

**Custos e riscos**

- A primeira visita depois de um tempo parado deve esperar de 1 a 2 minutos
  (estimativa: o Render acordar mais a API ligar).
- O processador é fraco: anomalias e treino levam cerca de 1 minuto ou mais, e
  um de cada vez. Com vários visitantes juntos, há fila.
- A memória fica perto do limite. Se passar, o Render reinicia a API, e a
  análise em andamento aparece como falha.
- Com 5 pedidos por minuto, uma análise com IA pode levar vários minutos. Se a
  cota acabar, ela segue o plano fixo, sem texto da IA.
- Sem SMTP, não há recuperação de senha, e a tela já avisa.
- Os planos grátis mudam sem aviso. Os limites acima precisam ser conferidos
  antes de publicar.
- O banco guarda dados de quem se cadastrar. O guia traz como apagar tudo.

**Como será verificado**

- Testes automáticos: arquivo some do disco e volta do banco, limite de
  espaço, convite certo e errado, pedido sem o segredo, endereço do banco com
  e sem TLS, e as telas novas.
- Migration testada para a frente e para trás.
- A mesma simulação de 512 MB, com os limites da demonstração.
- Depois de publicado: teste de fumaça no endereço real. O cabeçalho secreto
  da Vercel, o IP do visitante e o tempo para acordar **só podem ser
  confirmados lá**.
