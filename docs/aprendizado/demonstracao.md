# A demonstração grátis: publicar sem pagar

Este capítulo explica a [ADR-0024](../decisions/0024-free-public-demo.md).
Abra os arquivos citados enquanto lê. Para publicar de verdade, o passo a passo
está em [demo.md](../operations/demo.md).

## O problema

O DataMind foi feito para um servidor com Docker, com disco e 8 GB de memória.
Na hospedagem grátis, a API tem 512 MB, um décimo de processador, e dorme
depois de 15 minutos sem visitas. Quando acorda, **o disco volta vazio**.

Publicar sem mudar nada daria um site que funciona no primeiro dia e quebra no
segundo: o banco diria "o arquivo está aqui", e o arquivo não estaria.

## Quem fica onde

```text
navegador ──► Vercel (site) ──► Render (API) ──► Neon (PostgreSQL)
```

O navegador só conhece a Vercel. Quando a tela pede `/api/...`, a Vercel repassa
para o Render. Esse repasse se chama **proxy reverso**. Para o navegador é tudo
o mesmo site, então os cookies de login funcionam sem abrir exceções.

## 1. O arquivo que volta sozinho

Arquivo: `backend/app/infrastructure/storage.py`.

Há duas classes com os mesmos métodos:

- `LocalStorage`: o disco é o lugar definitivo. É o padrão.
- `DatabaseStorage`: o disco é só um rascunho, e o PostgreSQL tem uma cópia.

O coração está em `load`:

```python
target = self.path(key)
if target.is_file():
    return target
content = await db.scalar(select(StoredFile.content).where(StoredFile.key == key))
```

Está no disco? Usa. Não está? Busca no banco, grava no disco e usa. Guardar
perto o que é caro de buscar longe chama-se **cache**. Um cache pode sumir sem
problema, porque o original está em outro lugar.

O resto do código não sabe qual das duas está em uso. Ele chama `storage.load`
e pronto. Trocar uma peça sem mexer em quem usa é o que se chama
**polimorfismo**.

### Por que `save` recebe a sessão do banco?

Para o arquivo e o registro entrarem na **mesma transação**: ou os dois são
gravados, ou nenhum. Assim nunca sobra um dataset sem arquivo.

## 2. O endereço do banco

Arquivo: `backend/app/database/url.py`.

O Neon entrega `postgresql://...?sslmode=require`. A biblioteca que usamos
espera outro começo e não conhece `sslmode`. A função `prepare_database_url`
faz a tradução, e a pessoa cola o endereço como recebeu.

Ela também liga a conferência do **certificado**. Criptografar impede que leiam
a conversa; conferir o certificado garante que você está falando com o servidor
certo. Uma coisa sem a outra deixa uma brecha.

## 3. O código de convite

Arquivos: `backend/app/services/auth.py` (`_check_invite`) e
`frontend/src/features/auth/components/register-form.tsx`.

A tela pergunta à API o que está ligado (`/system/capabilities`) e só então
mostra o campo. Mas quem **decide** é sempre a API. A tela é uma cortesia:
qualquer pessoa pode mandar um pedido sem passar por ela.

A comparação usa `tokens_match`, que leva o mesmo tempo para qualquer erro. Com
um `==` comum, a resposta sairia um pouquinho mais rápido quando a primeira
letra já está errada, e alguém poderia adivinhar letra por letra pelo relógio.

## 4. O segredo entre a Vercel e a API

Arquivos: `backend/app/core/middleware.py` (`OriginSecretMiddleware`) e
`frontend/vercel.json`.

Num servidor com Docker, a API fica numa rede interna, e só o site chega nela.
No Render ela tem endereço público. Isso cria um problema com o **IP**: a API
conta as tentativas de login por IP, e quem informa o IP é o proxy, num
cabeçalho chamado `X-Forwarded-For`. Quem falasse direto com a API poderia
escrever qualquer coisa ali e ter tentativas infinitas.

A solução: a Vercel coloca um segredo em cada pedido, e a API recusa quem não o
tem. O segredo nunca chega ao navegador.

Um **middleware** é código que roda antes de toda rota, como o porteiro do
prédio. `/health` fica de fora, porque o Render precisa dele para saber se a API
está viva.

## 5. O aviso de "acordando"

Arquivo: `frontend/src/services/server-status.ts`.

A primeira visita pode esperar mais de um minuto. Sem aviso, a pessoa acha que o
site quebrou e vai embora. A regra: um pedido passou de 3 segundos, e a API não
responde a nada há mais de 10 minutos. Um envio grande, no meio do uso, não
conta.

## 6. Descobrir o limite medindo

Os limites do `render.yaml` não são chutes. Rodamos a API presa a 512 MB e 0,1
de processador, com um recurso do Linux chamado **cgroups** (o mesmo que o
Docker usa), e medimos cada tarefa. Sem os limites, treinar com 20 mil linhas
passava de 512 MB. Com uma amostra de 1.500 linhas, cabe.

Quando o recurso é pouco, meça antes de decidir o que cortar.

## Exercícios

1. Em `storage.py`, o que `load` devolve quando o arquivo não está nem no disco
   nem no banco? Por quê?
2. Por que o Render usa `/health/live` e não `/health/ready`? (Dica: qual dos
   dois consulta o banco, e o que o Neon cobra?)
3. O convite errado responde 403. Por que não 401?

<details>
<summary>Respostas</summary>

1. O caminho, mesmo sem o arquivo. Quem for ler recebe o erro de arquivo
   ausente e trata, como já fazia antes.
2. `/health/ready` consulta o banco. O Render pergunta o tempo todo, então o
   Neon nunca descansaria e gastaria as horas grátis.
3. 401 quer dizer "não sei quem você é, faça login". 403 quer dizer "entendi o
   pedido, mas você não tem permissão". Fazer login não resolveria.

</details>
