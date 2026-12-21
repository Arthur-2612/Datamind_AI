# Fase 6 — Relatórios e modelos

Até a Fase 5, tudo que a plataforma calculava ficava **dentro dela**: dava
para ler o relatório na tela, mas não levá-lo para uma reunião; o treino
comparava modelos, mas jogava todos fora no fim. Nesta fase os resultados
saem da plataforma e os modelos passam a trabalhar:

| O quê | Para quê | Onde |
|---|---|---|
| **PDF do relatório** | levar a análise para quem não usa a plataforma | `backend/app/reports/pdf.py`, `templates/report.html` |
| **CSV das tabelas** | abrir um resultado numa planilha | `backend/app/reports/csv_export.py` |
| **Página de relatórios** | achar e ler qualquer relatório | `frontend/src/features/reports/` |
| **Registro de modelos** | guardar o modelo recomendado, com versões | `backend/app/ml/artifacts.py`, `app/models/ml_model.py` |
| **Previsões** | usar o modelo com dados novos (formulário ou CSV) | `backend/app/ml/predict.py`, `app/services/predictions.py` |
| **Comparação de modelos** | ver qual versão foi melhor em cada métrica | `frontend/src/features/models/compare.ts` |

A decisão de arquitetura está em
`docs/decisions/0018-phase-6-reports-and-models.md`. A regra de sempre
continua: **o PDF, o CSV e as previsões só mostram números que o Python
calculou.** Nenhuma tela recalcula ou "arredonda para melhor".

---

## 1. O relatório é a própria análise

O modelo de dados original previa uma tabela `reports`, com uma cópia do
relatório e o arquivo gerado. Não criamos essa tabela. Por quê?

O relatório já existe: o resumo e os destaques ficam em `analyses.report`, e
os resultados de cada passo ficam nas tarefas. Uma segunda cópia em outra
tabela teria um problema clássico: **duas fontes para o mesmo dado**. Se uma
mudar e a outra não, qual está certa?

Então:

- o **id do relatório é o id da análise**;
- `GET /reports` é só a lista de análises concluídas que têm relatório
  (reaproveita a mesma consulta do histórico, com um filtro a mais);
- o PDF é **gerado na hora** de cada download. Um relatório de poucas
  páginas leva cerca de um segundo; guardar arquivos exigiria apagá-los e
  atualizá-los depois, sem ganho real agora.

> Regra prática: antes de criar uma tabela, pergunte se o dado já existe em
> outro lugar. Copiar é fácil; manter duas cópias iguais é difícil.

---

## 2. Do relatório ao PDF: Jinja2 → HTML → WeasyPrint

Gerar um PDF "na mão" (posicionando cada texto em coordenadas) é trabalhoso.
O caminho mais simples é escrever **HTML e CSS**, que você já conhece, e
deixar uma biblioteca transformá-lo em páginas:

```
dados da análise ──► template Jinja2 ──► HTML ──► WeasyPrint ──► PDF
   (Python)            (report.html)                (Pango)
```

- **Jinja2** é um sistema de *templates*: um HTML com "buracos" que o Python
  preenche (`{{ doc.title }}`, `{% for step in doc.sections %}`).
- **WeasyPrint** lê esse HTML e o CSS de impressão (`@page`, margens,
  "Page 1 of 3" no rodapé) e desenha o PDF.

O WeasyPrint precisa de bibliotecas do **sistema operacional** para desenhar
texto (Pango, HarfBuzz) e de uma fonte (DejaVu). Por isso a imagem Docker do
backend ganhou um `apt-get install` e a CI instala as mesmas bibliotecas. É a
primeira dependência da plataforma que não vem só do `pip`/`uv`.

### Tabelas longas

Uma tabela de resultado pode ter milhares de linhas. O PDF mostra até 50 e
avisa quantas ficaram de fora ("7 more are in the CSV download"). A tabela
completa continua disponível no CSV.

Um detalhe de CSS de impressão: no começo, cada tabela tinha
`break-inside: avoid` ("não quebre no meio"). Com uma tabela de 50 linhas,
isso empurrava a tabela inteira para a página seguinte e deixava um buraco
em branco. A correção foi manter só o **título** junto da tabela
(`break-after: avoid` nos títulos) e repetir o cabeçalho em cada página
(`thead { display: table-header-group }`).

---

## 3. Segurança do PDF: dado do dataset não é HTML

Nomes de colunas e valores vêm do arquivo que a pessoa enviou. Ela poderia
ter uma coluna chamada:

```
<img src="file:///etc/passwd">
```

Se esse texto entrasse no HTML como HTML, o WeasyPrint tentaria **carregar o
arquivo** do servidor e desenhá-lo no PDF. Ou acessar um endereço interno da
rede (um ataque chamado **SSRF**, *server-side request forgery*: fazer o
servidor buscar algo em nome do atacante). Duas proteções independentes:

1. **Autoescape do Jinja2.** Todo `{{ valor }}` sai "escapado": `<` vira
   `&lt;`, então o texto aparece no PDF como texto, nunca como tag.
2. **`url_fetcher` que recusa tudo.** O WeasyPrint pede cada recurso externo
   (imagem, fonte, CSS) a uma função. A nossa sempre responde "não"
   (`NoExternalResources`). Mesmo que uma tag escapasse, nada seria lido.

O teste `test_pdf_never_fetches_external_resources` injeta de propósito um
`<img>` apontando para um arquivo local e outro para a rede, e confere que
nenhuma busca aconteceu. Duas camadas são de propósito: se uma falhar, a
outra ainda protege (**defesa em profundidade**).

---

## 4. CSV e a "injeção de fórmulas"

Planilhas como Excel e LibreOffice tratam como **fórmula** qualquer célula
que comece com `=`, `+`, `-` ou `@`. Uma célula com

```
=HYPERLINK("http://site-malicioso", "Clique aqui")
```

viraria um link ativo no computador de quem abriu o arquivo. Como o
conteúdo vem do dataset (dado não confiável), o export coloca um apóstrofo
na frente desses textos (`'=HYPERLINK(...)`): a planilha mostra o texto como
texto. Números continuam números (`-5` fica `-5`); só **textos** que começam
com esses caracteres são alterados.

A mesma proteção vale para o CSV que volta das previsões em lote.

---

## 5. Download autenticado no navegador

O jeito mais simples de baixar um arquivo é um link:
`<a href="/api/v1/reports/123/download">`. Funciona, mas tem dois defeitos
aqui:

- se o token de acesso expirou, o servidor responde 401 e o navegador
  mostra uma página de erro em JSON;
- enquanto o PDF é gerado, a pessoa não vê nada acontecendo.

Por isso o botão baixa **pelo mesmo cliente da API** (`useDownloadReport`):

1. pede o arquivo com `parseAs: "blob"` (um *blob* é um pedaço de dados
   binários na memória do navegador);
2. se o token expirou, o cliente renova a sessão e tenta de novo, como em
   qualquer outro pedido;
3. lê o nome do arquivo do cabeçalho `Content-Disposition`;
4. cria um endereço temporário para o blob (`URL.createObjectURL`), "clica"
   num link invisível e libera o endereço.

Enquanto isso, o botão fica desabilitado com "Preparing…"; se der errado,
um aviso explica o motivo.

O nome do arquivo também é tratado no servidor (`file_name`): só letras,
números e hífens. Um título com aspas ou quebra de linha poderia quebrar o
cabeçalho HTTP.

---

## 6. Registro de modelos: guardar o recomendado

Na Fase 4, `train_models` comparava quatro modelos e recomendava um. Agora,
quando algum modelo vence o baseline, o recomendado é **guardado**.

O que se guarda é o **pipeline** inteiro do scikit-learn, não só o
estimador:

```
pipeline = [preparação dos dados] → [modelo]
            (preencher vazios,       (ex.: regressão linear)
             padronizar números,
             categorias em 0/1)
```

Guardar só o modelo seria um erro comum: na hora de prever, os dados novos
precisam passar **exatamente** pela mesma preparação do treino (mesma
mediana para preencher vazios, mesmas categorias). Com o pipeline, isso é
automático.

### Quem grava o arquivo?

O treino roda num **processo filho** (Fase 4). O modelo treinado vive na
memória desse processo. Mandá-lo inteiro para o processo da API pelo "cano"
(pipe) seria pesado e desnecessário. Então:

1. o motor escolhe o id do modelo e o caminho do arquivo **antes** do treino;
2. o filho grava o pipeline nesse caminho com `joblib` e calcula o hash;
3. o filho devolve só a **descrição** (algoritmo, colunas, métricas,
   `input_schema`) e o hash;
4. o motor cria a linha em `ml_models` **na mesma transação** que conclui o
   passo do treino.

O resultado da ferramenta (`ToolResult`) carrega o modelo e a descrição em
**campos privados** do Pydantic (`PrivateAttr`, com nome começando por `_`).
Campos privados não vão para o JSON: o modelo nunca aparece na resposta da
API nem é gravado no banco junto do resultado.

### Versões

O nome do modelo é a coluna prevista (por exemplo, `preco`). Cada novo
treino do mesmo alvo no mesmo projeto ganha a versão seguinte: 1, 2, 3… A
restrição `UNIQUE (project_id, name, model_version)` garante que dois
modelos nunca tenham o mesmo número. A conta da próxima versão inclui os
modelos excluídos: **um número de versão nunca é reutilizado**, então "preco
v2" sempre se refere ao mesmo modelo.

---

## 7. Por que abrir um modelo é perigoso (e como fazemos com segurança)

O `joblib` usa o **pickle** do Python. Um pickle não guarda só dados: ele
guarda instruções para recriar objetos, e **abrir um pickle pode executar
qualquer código**. Um arquivo de modelo adulterado poderia, ao ser aberto,
apagar arquivos ou roubar segredos do servidor.

Três regras tornam isso seguro aqui:

1. **Só abrimos arquivos que o próprio servidor gravou.** Não existe upload
   de modelos.
2. **O caminho é montado a partir dos ids** (`models/<projeto>/<modelo>.joblib`)
   e passa pelo `LocalStorage`, que recusa caminhos fora da pasta de dados.
   Nada vindo da pessoa vira caminho no disco.
3. **O hash SHA-256 do arquivo fica no banco** e é conferido **antes** de
   abrir. Um hash é uma "impressão digital" do arquivo: mudou um byte, mudou
   o hash. Se não bater, o servidor recusa (`409 model_unavailable`) e
   registra um erro no log.

O teste `test_a_changed_model_file_is_never_opened` acrescenta bytes ao
arquivo de um modelo de verdade e confere que a previsão é recusada.

> A ADR registrou a alternativa: o formato ONNX não executa código ao
> abrir, mas exige conversores e nem todo pipeline converte. Com as três
> regras acima, o joblib é seguro o bastante para este projeto.

---

## 8. `input_schema`: o que o modelo espera receber

No treino, o servidor anota cada coluna usada:

```json
[
  {"name": "quantidade", "type": "number", "minimum": 0, "maximum": 16},
  {"name": "cor", "type": "category", "categories": ["azul", "verde"],
   "all_categories_listed": true},
  {"name": "promo", "type": "boolean"}
]
```

Na previsão, cada valor é conferido **antes** de abrir o modelo
(`app/ml/predict.py`):

| Situação | O que acontece |
|---|---|
| Falta uma coluna do treino | erro 422: `Missing column: quantidade.` |
| Texto numa coluna numérica | erro 422: `quantidade: 'muitos' is not a number.` |
| `true`/`yes`/`1` numa coluna sim/não | aceito como "sim" |
| Campo vazio | aceito como **ausente**; o pipeline preenche como no treino |
| Coluna a mais | ignorada, com aviso |
| Categoria que o modelo nunca viu | aceita, com aviso |

Dois cuidados merecem atenção:

- **`True` é um número em Python** (`isinstance(True, int)` dá `True`). Sem
  um teste específico, `{"quantidade": true}` passaria como `1`. O código
  recusa booleanos em colunas numéricas de propósito.
- **Categorias desconhecidas só são avisadas quando sabemos todas.** O
  formulário guarda até 50 categorias como dica. Se a coluna tinha mais que
  isso, um valor fora da lista pode ser conhecido do modelo; por isso
  `all_categories_listed` diz se o aviso é confiável. Melhor não avisar do
  que avisar errado.

No lote (CSV), o arquivo é lido **todo como texto** (`dtype=str`,
`keep_default_na=False`): assim é a nossa conversão que decide o que é
número ou vazio, e o arquivo devolvido mantém os valores exatamente como
vieram. Cada erro diz a linha (`Row 2, quantidade: ...`), e no máximo 20
erros voltam de uma vez.

---

## 9. Prever sem travar a API

Abrir o modelo e prever é rápido, mas ainda é trabalho de CPU. A previsão
roda numa **thread** (`asyncio.to_thread`), então a API continua atendendo
outros pedidos. Um `threading.Lock` garante **uma previsão por vez**: cada
uma carrega o modelo na memória, e duas ao mesmo tempo dobrariam o uso.

O lote tem limites configuráveis no `.env` (`PREDICT_MAX_BYTES`, padrão
5 MB, e `PREDICT_MAX_ROWS`, padrão 10.000). O servidor lê só até o limite
mais um byte: basta para saber que passou, sem carregar o resto.

**As previsões não são gravadas.** Sem efeito colateral, repetir o mesmo
pedido dá o mesmo resultado; por isso a chave de idempotência
(`Idempotency-Key`) prevista na especificação não foi necessária.

O lote devolve JSON (número de linhas, avisos, nome do arquivo e o CSV), não
o arquivo direto. Assim a tela mostra os avisos (por exemplo, colunas
ignoradas) e oferece o botão "Download predictions".

---

## 10. Comparar modelos com o sentido certo

Nem toda métrica é "maior é melhor":

| Métrica | Melhor |
|---|---|
| F1, acurácia, R² | maior |
| RMSE, MAE (erros) | menor |

O sentido de cada métrica é gravado junto com ela no treino
(`higher_is_better`). A tela não precisa saber nada sobre métricas: só lê o
sentido e destaca o melhor valor de cada linha. Regras do destaque
(`compareModels`):

- empate de todos: ninguém é destacado;
- só um modelo tem a métrica: nada a comparar, sem destaque;
- só modelos do mesmo tipo de problema podem ser marcados juntos;
- se os modelos usaram dados diferentes (outra versão do dataset), a tela
  avisa que as métricas não se comparam diretamente.

Para leitores de tela, o valor destacado ganha o texto "(best)", porque
negrito sozinho não é lido em voz alta.

---

## 11. Testes desta fase

- **Unidade (backend):** fórmula neutralizada no CSV, formato dos números
  igual ao da tela, HTML escapado, PDF sem buscas externas, descrição do
  modelo recomendado, gravação no processo filho com hash conferido,
  arquivo alterado recusado, cada regra de validação das previsões.
- **Integração (PostgreSQL real):** o treino registra o modelo e o arquivo
  existe; versões 1, 2 e, depois de excluir a 2, a próxima é 3; sem modelo
  quando nada vence o baseline; previsão de `quantidade = 3` dá `30`
  (porque `preco = 10 × quantidade`); privacidade (404 para modelo e
  relatório alheios) e CSRF.
- **Vitest:** downloads pelo cliente da API, comparação com o sentido de
  cada métrica, formulário enviando os valores e mostrando os problemas.
- **E2E:** baixar o PDF (o arquivo começa com `%PDF`) e um CSV com as mesmas
  colunas da tela; treinar duas vezes, comparar as versões, prever uma linha
  e um arquivo, baixar o resultado. Tudo com verificação de acessibilidade.

---

## 12. Exercícios para fixar

1. Em `csv_export.py`, por que `-5` (número) não ganha apóstrofo, mas `"-5"`
   (texto) ganha? Que problema haveria se números também fossem alterados?
2. Abra `report.html` e encontre o `{{ doc.question }}`. O que apareceria no
   PDF se a pergunta fosse `<b>oi</b>`? Por quê?
3. Treine duas vezes o mesmo alvo, exclua a versão 2 e treine de novo. Qual
   número a nova versão recebe? Onde, em `engine.py`, isso é decidido?
4. Por que o servidor guarda o pipeline inteiro e não só o modelo? Pense no
   que aconteceria com uma coluna vazia na previsão.
5. Em `predict.py`, por que `_convert` testa `isinstance(value, bool)` antes
   de tentar `float(value)`?

---

## Glossário da fase

- **Template (Jinja2):** texto com "buracos" que o programa preenche.
- **Autoescape:** trocar `<`, `>` e aspas por códigos para que texto nunca
  vire HTML.
- **SSRF:** fazer o servidor buscar um endereço escolhido pelo atacante.
- **Injeção de fórmulas (CSV injection):** célula de planilha que executa
  uma fórmula ao abrir o arquivo.
- **Blob:** bloco de dados binários na memória do navegador.
- **`Content-Disposition`:** cabeçalho que diz ao navegador para baixar e
  com qual nome.
- **Pipeline:** sequência de etapas (preparação + modelo) tratada como uma
  coisa só.
- **Pickle / joblib:** formatos que salvam objetos Python; abrir um pode
  executar código.
- **Hash (SHA-256):** impressão digital de um arquivo; qualquer mudança gera
  outro valor.
- **Versionamento:** cada novo treino vira uma versão nova, sem apagar as
  anteriores.
- **Idempotente:** repetir a operação dá o mesmo resultado, sem efeito a
  mais.
- **Defesa em profundidade:** várias proteções independentes para o mesmo
  risco.
