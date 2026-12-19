# Riscos técnicos e mitigação

Probabilidade (P) e impacto (I): Alta, Média, Baixa.

| # | Risco | P | I | Mitigação |
|---|---|---|---|---|
| R1 | **LLM inventa números ou conclusões** | A | A | LLM não calcula (ADR-0005); seções numéricas determinísticas; verificador de fundamentação numérica (ADR-0013); `Finding` exige citação de `result_id`. |
| R2 | **Prompt injection via conteúdo do dataset** (nomes de colunas, células, JSON) | M | A | Dados entram só como resumos delimitados; instruções em `static_instruction`; ferramentas com escopo verificado em callback; LLM sem acesso a SQL, arquivos ou rede; testes com datasets maliciosos. |
| R3 | **Planos inválidos ou instáveis do LLM** | A | M | `output_schema` + `PlanValidator`; um replanejamento com feedback; templates determinísticos como base (ADR-0006). |
| R4 | **Mudanças de API do Google ADK** (2.x evolui rápido) | M | M | Versão fixada no lock; ADK isolado em `app/agents/base.py` e no resolver; testes de contrato do adaptador; atualização como tarefa própria. |
| R5 | **Ausência de chave de LLM** em desenvolvimento/CI | A | M | Modo sem LLM funcional e honesto; `FakeLlm` apenas em testes; avaliação real opcional quando a chave existir. |
| R6 | **Custo de tokens descontrolado** | M | M | Orçamento por análise, contagem por execução, resumos compactos, limite de tarefas e agentes, modelos por agente configuráveis. |
| R7 | **Datasets grandes estourando memória** | A | A | Limites de upload/linhas/colunas; Parquet colunar; leitura só das colunas necessárias; amostragem documentada; process pool com rlimit de memória. |
| R8 | **Arquivos maliciosos** (zip bomb em XLSX, CSV gigante em uma linha, JSON profundo, fórmulas) | M | A | Validação de assinatura, limite de descompressão, timeout de parse, limites de tamanho de célula e profundidade; fórmulas lidas como valores; `.xlsm` rejeitado; exportação CSV neutraliza fórmulas (`=`, `+`, `-`, `@`). |
| R9 | **Vazamento de dados entre usuários** | B | A | Escopo obrigatório nos repositórios; 404 para recurso alheio; teste parametrizado cobrindo todos os endpoints; caminhos de storage derivados do banco, nunca da entrada. |
| R10 | **Vazamento estatístico em ML** (target leakage, test set reutilizado) | M | A | Pipelines sklearn ajustados só no treino; detecção de features altamente correlacionadas com o alvo; split temporal/por grupo; teste com dataset que vaza propositalmente. |
| R11 | **Worker travado ou morto no meio da análise** | M | M | Heartbeat e recuperação de jobs; tarefas idempotentes por `task_key`; timeouts em todos os níveis. |
| R12 | **Perda de eventos SSE** em reconexão ou queda do Redis | M | M | Eventos persistidos na mesma transação; replay por `Last-Event-ID`; fallback por polling. |
| R13 | **Interface com cara de template de IA** | M | M | Design tokens e componentes definidos antes das telas; revisão visual por screenshot a cada tela; regras de "evitar" da especificação como checklist. |
| R14 | **Escopo grande para um único desenvolvedor** | A | A | Fases com entregáveis verificáveis; aprovação ao fim de cada fase; nada declarado pronto sem teste. |
| R15 | **Ambiente de desenvolvimento remoto sem daemon Docker** | A | B | Testes com PostgreSQL/Redis locais; build e smoke test das imagens no CI. |
| R16 | **Dependências com binários nativos** (WeasyPrint, XGBoost) aumentando a imagem | M | B | Build multi-stage; imagem do worker separada da API se o tamanho justificar. |
| R17 | **Conclusões estatísticas indevidas** (causalidade, múltiplas comparações) | M | M | Instruções dos agentes proíbem causalidade; correção de múltiplas comparações (Holm/BH) nas ferramentas; pressupostos verificados e reportados. |
