# Publicar a demonstração grátis

Este guia põe o DataMind num link público sem pagar nada: o site na Vercel, a
API no Render e o banco no Neon. O motivo de cada escolha está na
[ADR-0024](../decisions/0024-free-public-demo.md).

É só para **demonstração, com dados fictícios**. Para uso de verdade, siga
[deploy.md](deploy.md), num servidor com Docker.

```text
navegador ──► Vercel (site) ──► Render (API) ──► Neon (banco e arquivos)
                                     ├──► Render Key Value (limites de uso)
                                     └──► Gemini (IA)
```

Os nomes dos botões podem mudar; os serviços atualizam os painéis com
frequência. Confira também se os planos grátis ainda são os da ADR-0024.

## Antes de começar

1. O código desta demonstração precisa estar na `main`.
2. Crie contas em [neon.com](https://neon.com), [render.com](https://render.com)
   e [vercel.com](https://vercel.com). Dá para entrar nas três com o GitHub.
3. Gere o segredo que a Vercel e o Render vão dividir:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

4. Escolha o **código de convite**. É ele que as pessoas digitam para criar
   conta. Use algo que não dê para adivinhar.

Guarde os dois num cofre de senhas. Eles vão **só** nos painéis: nunca no
código, num print ou numa conversa.

## 1. Chave da IA (Google AI Studio)

1. Em [aistudio.google.com](https://aistudio.google.com), crie uma chave num
   projeto **sem faturamento ligado**. Assim, se a cota acabar, a IA para; ela
   nunca vira uma conta para pagar.
2. Na página de limites do AI Studio, veja quantos pedidos por dia cada modelo
   aceita de graça e anote o **nome exato** do modelo com a maior cota. Uma
   análise faz vários pedidos: um para cada passo, um para o resumo e, quando
   a pessoa escreve uma pergunta, um para o plano.

Se a cota acabar, as análises continuam com o plano fixo e sem os textos da
IA. Os números não mudam, porque quem calcula é o Python.

## 2. Banco (Neon)

1. Crie um projeto na região **AWS US East 1 (N. Virginia)**, a mais perto do
   Render e da Vercel.
2. Clique em **Connect**, **desligue "Connection pooling"** e copie o endereço.
   Ele começa com `postgresql://` e não tem `-pooler` no meio.

O endereço tem a senha do banco: trate como segredo.

## 3. API (Render)

1. **New > Blueprint** e escolha o repositório. O Render lê o
   [`render.yaml`](../../render.yaml) e mostra dois serviços: `datamind-api` e
   `datamind-redis`.
2. Preencha o que ele pedir:

| Variável            | Valor                                        |
| ------------------- | -------------------------------------------- |
| `DATABASE_URL`      | o endereço copiado do Neon                   |
| `ORIGIN_SECRET`     | o segredo que você gerou                     |
| `REGISTRATION_CODE` | o código de convite                          |
| `GEMINI_API_KEY`    | a chave do AI Studio                         |
| `LLM_DEFAULT_MODEL` | o nome exato do modelo (começa com `gemini`) |

3. Confirme e espere o serviço ficar **Live**. A primeira vez demora mais,
   porque ele monta a imagem do Docker. As tabelas são criadas sozinhas.
4. Copie o endereço que aparece no alto da página do serviço. Ele termina em
   `.onrender.com` e pode ter letras a mais no nome, como
   `https://datamind-api-x1y2.onrender.com`.

Abra esse endereço com `/health/ready` no fim: deve aparecer `"status":"ok"`.

## 4. Site (Vercel)

1. **Add New > Project** e escolha o mesmo repositório.
2. Em **Root Directory**, escolha `frontend`.
3. Em **Environment Variables**, adicione:

| Variável           | Valor                                       |
| ------------------ | ------------------------------------------- |
| `API_INTERNAL_URL` | o endereço do Render, **sem** barra no fim  |
| `ORIGIN_SECRET`    | o mesmo segredo que está no Render          |

4. Clique em **Deploy**. Se faltar uma variável, o build para e diz qual.
5. Copie o endereço que aparece em **Domains**, na página do projeto.

A chave da IA **não** vai na Vercel. Só a API usa.

## 5. Conferir

Troque `SUA-API` e `SEU-SITE` pelos **seus** endereços, os que você copiou do
Render e da Vercel (no Windows, use o Git Bash):

```bash
DEMO_API=https://SUA-API.onrender.com infrastructure/scripts/smoke-test.sh https://SEU-SITE.vercel.app
```

Ele confere o HTTPS, os cabeçalhos de segurança, a API com o banco, o login
obrigatório e se a API recusa quem não passa pelo site.

Depois, no navegador:

1. Tente criar uma conta com um convite errado: a tela deve recusar.
2. Crie com o convite certo, envie um CSV fictício e rode uma análise.
3. Em **Configurações**, veja o IP da sua sessão e compare com o de um site
   como [ifconfig.me](https://ifconfig.me). Se forem iguais, o limite de
   tentativas de login está contando por pessoa.
4. Fique 20 minutos sem usar e abra de novo. A tela avisa que o servidor está
   acordando, e o seu dataset precisa continuar lá.

## O que esperar

Medido numa simulação com a configuração do `render.yaml`, 512 MB e 0,1 de
processador, com um arquivo de 20 mil linhas. São tempos aproximados: a IA da
simulação recusava os pedidos na hora, então some o tempo de resposta do
Gemini.

| O que a pessoa faz                        | Sozinha      | Duas pessoas juntas |
| ----------------------------------------- | ------------ | ------------------- |
| Enviar o arquivo                          | 2 s          | 4 s                 |
| Análise exploratória, com IA              | 1 min        | 3 min               |
| Treinar modelos, com IA                   | 2 min        | 2 min e meio        |
| Baixar o PDF                              | 10 a 20 s    | 40 s                |

A maior parte da espera é a fila de 5 pedidos por minuto da IA, dividida entre
todas as pessoas.

- **Primeira visita depois de um tempo parado:** de 1 a 2 minutos. O Render
  leva cerca de 1 minuto para acordar, e a API mais uns 35 segundos para ligar.
- **Memória:** o pico foi de 427 MB com uma pessoa e 467 MB com duas ou três,
  de 512 MB. Funciona para poucas visitas ao mesmo tempo, não para muitas.

## No dia a dia

- **Trocar ou encerrar o convite:** mude `REGISTRATION_CODE` no Render. Quem já
  tem conta continua entrando.
- **Trocar o segredo:** mude `ORIGIN_SECRET` nos dois painéis e publique os
  dois de novo. Até lá, o site mostra erro.
- **Atualizar:** um push na `main` publica o site e, se a API mudou, a API.
- **Variável nova com `sync: false` no `render.yaml`:** o Render só pergunta na
  primeira vez. Depois, adicione à mão no serviço.

## Apagar os dados

Para limpar tudo e continuar com a demonstração, abra o **SQL Editor** do Neon.
Este comando apaga **todas** as contas, projetos e arquivos, sem volta:

```sql
TRUNCATE users, stored_files CASCADE;
```

Depois, reinicie o serviço no Render para limpar também o disco dele.

Para encerrar de vez: apague o projeto na Vercel, os dois serviços no Render, o
projeto no Neon e a chave no AI Studio.

## Problemas comuns

| O que aparece                                             | O que fazer                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| O build da Vercel para em `API_INTERNAL_URL must be…`     | Confira a variável: começa com `https://` e não tem barra no fim.                                    |
| "Este endereço só responde ao site do DataMind"           | `ORIGIN_SECRET` está diferente nos dois painéis. Depois de corrigir, publique de novo.               |
| O site fica em "Acordando o servidor"                     | Veja os logs no Render. `Add it to the environment variables` indica a variável que falta.           |
| O log fala em `password authentication failed` ou `SSL`   | Copie de novo o endereço do Neon.                                                                    |
| O envio diz que não há espaço                             | O limite de 700 MB acabou. Exclua datasets (o espaço volta em 30 dias) ou apague os dados.           |
| Uma análise falha no meio e o site volta a "acordar"      | A API passou dos 512 MB e reiniciou. Rode de novo com um arquivo menor.                              |
| As análises vêm sem texto da IA                           | A cota do dia acabou ou o nome do modelo está errado. Os logs do Render dizem qual.                  |

## O que só dá para confirmar no ar

Os testes do projeto cobrem o resto, mas estas três coisas dependem dos
serviços: a Vercel enviar o cabeçalho secreto, o IP do visitante chegar certo e
o tempo para acordar. São os passos da seção "Conferir".
