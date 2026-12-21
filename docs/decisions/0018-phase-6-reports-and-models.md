# ADR-0018 — Relatórios e modelos da Fase 6

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-21)
- **Data:** 2026-12-21

## Contexto
A Fase 6 (backlog, itens 6.1 a 6.5) entrega: exportar relatórios em PDF e
CSV, uma página de relatórios, um registro de modelos treinados com versões,
previsões a partir desses modelos e a comparação de modelos na interface.

Hoje:
- O relatório de cada análise já existe em `analyses.report` (destaques,
  problemas e resumo conferido) e os resultados de cada passo ficam nas
  tarefas (fatos, tabelas, gráficos e notas). Nada pode ser baixado.
- A ferramenta `train_models` (ADR-0016) compara modelos num processo filho,
  recomenda um e **descarta todos** ao terminar. Não há previsões.
- A ADR-0013 já escolheu Jinja2 → HTML → WeasyPrint para o PDF. A ADR-0016
  deixou para esta fase XGBoost, salvar modelos (joblib) e previsões.

Esta ADR muda a imagem Docker (bibliotecas do sistema para o PDF), guarda
arquivos executáveis no servidor (modelos) e cria uma tabela nova. Por isso
precisa de aprovação.

## Decisão

### 1. Relatório = a análise concluída (sem tabela `reports`)
- O modelo de dados previa uma tabela `reports` com o arquivo gerado. **Não
  vamos criá-la:** o conteúdo já está em `analyses.report` e nas tarefas.
  Uma segunda cópia poderia ficar diferente da original.
- O **id do relatório é o id da análise**. `GET /api/v1/reports` lista as
  análises concluídas do usuário que têm relatório (mesmos filtros e
  paginação do histórico); escopo do dono, 404 para análise alheia.
- O PDF é **gerado na hora** a cada download, não fica guardado. Gerar um
  relatório de poucas páginas leva cerca de 1 s; guardar arquivos traria
  limpeza e invalidação sem ganho real agora.

### 2. Exportação PDF com WeasyPrint (aplica a ADR-0013)
- `GET /api/v1/reports/{id}/download?format=pdf`: um template Jinja2 monta o
  HTML (título, dataset e versão, data, resumo conferido, destaques,
  problemas e, para cada passo, fatos, notas e tabelas) e o WeasyPrint o
  converte em PDF. Resposta com `Content-Disposition: attachment`.
- **Gráficos não entram no PDF nesta fase.** Eles são desenhados no
  navegador; desenhá-los no servidor exigiria outra biblioteca. O PDF diz
  "Charts are available in the web report" e lista os títulos.
- Tabelas longas: até 50 linhas por tabela no PDF, com aviso de quantas
  linhas ficaram de fora (a tabela completa sai no CSV).
- **Segurança:** o conteúdo do dataset é texto não confiável.
  - O Jinja2 roda com *autoescape*: nada vira HTML de verdade.
  - O WeasyPrint recebe um `url_fetcher` que **recusa qualquer URL**: o PDF
    não busca arquivos locais nem endereços da rede (evita SSRF e leitura de
    arquivos do servidor). Fontes e estilos vêm embutidos no template.
- **Imagem Docker:** a imagem do backend instala `libpango-1.0-0` e
  `libpangoft2-1.0-0` (e uma fonte, `fonts-dejavu-core`). Aumenta a imagem
  em cerca de 40 a 60 MB (risco R16, aceito). Fora do Docker, quem roda os
  testes precisa dessas bibliotecas; o teste de PDF é pulado com aviso
  claro quando elas faltam, e a CI as instala.

### 3. Exportação CSV
- `GET /api/v1/reports/{id}/download?format=csv&task={task_key}&table={n}`
  baixa uma tabela de resultado (a `n`-ésima do passo `task_key`). A página
  mostra um botão "Download CSV" em cada tabela.
- **Injeção de fórmulas:** células de texto que começam com `=`, `+`, `-`,
  `@`, tab ou retorno de carro ganham um apóstrofo na frente, para que
  planilhas não as executem como fórmula.

### 4. Página de relatórios (`/reports` e `/reports/[id]`)
- `/reports`: lista com dataset, tipo, data e botões de download.
- `/reports/[id]` (ReportViewer): resumo, destaques, problemas, resultados
  por passo (tabelas e gráficos já existentes) e os botões "Download PDF" e
  "Download CSV". A página da análise ganha um link para o relatório.
- Estados de carregando, vazio, sucesso, erro e desabilitado, como nas
  outras telas.

### 5. Registro de modelos (`ml_models`)
- Quando `train_models` recomenda um modelo, o **processo filho salva só o
  modelo recomendado** (o pipeline completo do scikit-learn: preparação dos
  dados + estimador) com `joblib` num caminho **escolhido pelo servidor**.
  Se nenhum modelo vence o baseline, nada é salvo.
- O motor registra o modelo **na mesma transação** que conclui o passo.
- Tabela `ml_models`, como no modelo de dados: `id`, `project_id`,
  `dataset_id`, `dataset_version_id`, `analysis_id` (`SET NULL`), `name`,
  `algorithm`, `problem_type`, `target_column`, `features`, `metrics`
  (as métricas de teste e de validação cruzada já calculadas),
  `input_schema`, `artifact_path`, `model_version`, `deleted_at`,
  `created_at`. Mudanças:
  - **Nova coluna `artifact_sha256`** (ver item 6).
  - **Sem a coluna `status`**: o modelo só tem um estado ("pronto"); a
    exclusão lógica (`deleted_at`) cobre o resto.
- **Versões:** o nome é o alvo (por exemplo `churn`). Cada novo treino do
  mesmo alvo no mesmo projeto cria a versão seguinte (1, 2, 3…), com a
  restrição única `(project_id, name, model_version)` já prevista. Nada é
  sobrescrito: versões antigas continuam disponíveis.
- **`input_schema`:** para cada coluna usada no treino, o tipo (numérica ou
  categoria) e, só como dica para o formulário, faixa observada (numéricas)
  ou até 50 categorias mais comuns. Tudo calculado pelo pandas no treino.
- `DELETE /models/{id}` faz a exclusão lógica e apaga o arquivo. Excluir o
  projeto exclui seus modelos.
- **XGBoost continua fora.** O `HistGradientBoosting` do scikit-learn, já
  usado, é do mesmo tipo de algoritmo e não traz dependência nova. Fica
  para a Fase 7 (desempenho), se os testes mostrarem necessidade.

### 6. Segurança ao carregar modelos
- Carregar um arquivo joblib **executa código** (é um *pickle*). Regras:
  - O sistema **só carrega arquivos que ele mesmo gravou**. Não existe
    upload de modelos.
  - O caminho vem do banco e é montado pelo servidor a partir do id
    (`models/{project_id}/{model_id}.joblib` dentro do `STORAGE_ROOT`),
    nunca de um valor enviado pela pessoa.
  - Antes de carregar, o servidor confere o SHA-256 do arquivo com o
    `artifact_sha256` gravado. Se for diferente, recusa e registra um erro.

### 7. Previsões
- `POST /api/v1/models/{id}/predict` (escopo do dono):
  - **Formulário:** JSON com um registro (`{"values": {coluna: valor}}`);
    devolve a previsão e, na classificação, a probabilidade de cada classe.
  - **Lote:** upload de um CSV (até 5 MB e 10.000 linhas); devolve um CSV
    com as colunas originais e a coluna `prediction` (com a mesma proteção
    contra injeção de fórmulas).
- **Validação pelo `input_schema` antes de carregar o modelo:** todas as
  colunas do treino precisam existir (colunas extras são ignoradas e
  informadas); colunas numéricas precisam ser números; campos vazios contam
  como ausentes, que o pipeline já trata como no treino. Erros voltam como
  422 com a lista de problemas por coluna (e por linha, no lote, até 20
  mensagens).
- Categorias que o modelo nunca viu são aceitas (o codificador já trata) e
  a resposta avisa quais eram.
- A previsão roda num *thread* da API (`asyncio.to_thread`), uma por vez,
  com o limite de linhas acima. Carregar e prever com modelos deste tamanho
  é rápido; não precisa do processo filho.
- **Previsões não são gravadas.** Sem efeito colateral, repetir a chamada
  dá o mesmo resultado; por isso o `Idempotency-Key` previsto na
  especificação não é necessário agora (volta se as previsões forem
  guardadas).

### 8. Páginas de modelos e comparação (`/models` e `/models/[id]`)
- `/models`: lista com nome, versão, algoritmo, problema, métrica principal,
  dataset e data. Caixas de seleção para comparar.
- `/models/[id]` (ModelCard): métricas, colunas usadas, versão do dataset,
  link para a análise que treinou, formulário de previsão (gerado a partir
  do `input_schema`) e envio de CSV em lote.
- **Comparação:** dois ou mais modelos lado a lado, só do mesmo tipo de
  problema (classificação com classificação). Para cada métrica, o melhor
  valor é destacado, respeitando o sentido (F1 maior é melhor; RMSE menor é
  melhor). Se os modelos usaram datasets ou versões diferentes, a tela
  avisa que as métricas não são diretamente comparáveis.
- O item "Models" do menu passa a funcionar.

## Alternativas consideradas
- **Gerar o PDF pelo navegador (imprimir a página):** não exige bibliotecas
  no servidor, mas não dá um download autenticado e igual para todos, como
  pede o backlog e a ADR-0013.
- **Guardar o PDF numa tabela `reports`:** evita gerar de novo, mas cria
  cópias que precisam ser apagadas e atualizadas. Pode voltar se a geração
  ficar lenta.
- **Salvar todos os modelos comparados:** mais arquivos e mais escolhas
  para a pessoa, sem uso claro; o recomendado é o que interessa.
- **Formato ONNX em vez de joblib:** não executa código ao carregar, mas
  adiciona conversores e nem todo pipeline converte. Com a regra "só
  carregar o que o servidor gravou" + hash, o joblib é seguro o bastante.

## Consequências
- Imagem do backend maior (Pango e fontes) e duas dependências novas:
  `weasyprint` e `jinja2` (o `joblib` já vem com o scikit-learn).
- Uma tabela nova (`ml_models`) com migration; arquivos de modelos no volume
  de storage, que o backup precisa incluir.
- O desvio do modelo de dados (sem `reports`, sem `status`, com
  `artifact_sha256`) é registrado em `docs/database/data-model.md`.
- Gráficos ficam fora do PDF até existir renderização no servidor.
