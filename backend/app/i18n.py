"""Textos do backend em português e em inglês (ADR-0022).

O backend escreve em inglês: rótulos dos resultados das ferramentas, notas,
títulos de passos, mensagens de erro. Este catálogo traduz esse texto **na
hora de responder**, conforme o idioma de quem pediu.

Como o frontend, a chave é a própria frase em inglês. Frases com partes que
variam (números, nomes de colunas) aparecem como modelos com marcadores:

    "Showing the {shown} strongest of {total} pairs."

Para traduzir, ``localize`` procura a frase exata; se não achar, tenta casar
a frase com um modelo e devolve o modelo em português com as mesmas partes.
Por isso:

- nada muda no banco e as análises antigas também saem traduzidas;
- números dentro do texto ganham o formato brasileiro (1.234,5);
- **dados do usuário nunca são traduzidos**: uma parte variável (nome de
  coluna, valor) entra como está, e quem chama pode passar os nomes das
  colunas do dataset em ``protected`` para que nunca sejam trocados.

Uma frase que não está no catálogo continua em inglês: é melhor do que
inventar uma tradução. Um teste confere que as frases das ferramentas estão
aqui.
"""

from __future__ import annotations

import re
from collections.abc import Collection
from functools import cache
from typing import Literal

from starlette.requests import HTTPConnection

Locale = Literal["en", "pt"]
LOCALE_COOKIE = "dm-locale"  # o mesmo cookie que o frontend grava


def pick_locale(saved: str | None, accept_language: str | None) -> Locale:
    """Escolha salva primeiro; senão, o idioma do navegador (``pt*`` vira português)."""
    if saved in ("en", "pt"):
        return saved  # type: ignore[return-value]
    first = (accept_language or "").split(",")[0].strip().lower()
    return "pt" if first.startswith("pt") else "en"


def request_locale(request: HTTPConnection) -> Locale:
    """O idioma de um pedido: cookie do seletor, senão o ``Accept-Language``."""
    return pick_locale(request.cookies.get(LOCALE_COOKIE), request.headers.get("accept-language"))


# --- Catálogo --------------------------------------------------------------------
# Inglês -> português. Agrupado por origem só para facilitar a leitura.

PT: dict[str, str] = {
    # Rótulos gerais de resultados e tabelas
    "% of filled": "% dos preenchidos",
    "25th percentile": "Percentil 25",
    "75th percentile": "Percentil 75",
    "Actual": "Real",
    "Anomalies %": "Anomalias %",
    "Anomalies found": "Anomalias encontradas",
    "Anomaly score": "Pontuação de anomalia",
    "Beats baseline": "Supera a referência",
    "Class": "Classe",
    "Column": "Coluna",
    "Column A": "Coluna A",
    "Column B": "Coluna B",
    "Columns": "Colunas",
    "Columns tested": "Colunas testadas",
    "Columns that look normal": "Colunas que parecem normais",
    "Columns used": "Colunas usadas",
    "Columns with empty cells": "Colunas com células vazias",
    "Columns with mixed types": "Colunas com tipos misturados",
    "Correlation": "Correlação",
    "Count": "Contagem",
    "Distinct": "Distintos",
    "Distinct values": "Valores distintos",
    "Effect size": "Tamanho do efeito",
    "Empty %": "Vazias %",
    "Empty cells": "Células vazias",
    "Example": "Exemplo",
    "Examples of others": "Exemplos dos outros",
    "Excess kurtosis": "Curtose em excesso",
    "Filled": "Preenchidos",
    "First period": "Primeiro período",
    "Group": "Grupo",
    "Groups": "Grupos",
    "Groups found": "Grupos encontrados",
    "Importance": "Importância",
    "Inertia": "Inércia",
    "Largest robust z": "Maior z robusto",
    "Last period": "Último período",
    "Looks like": "Parece ser",
    "Looks normal": "Parece normal",
    "Lower fence": "Limite inferior",
    "Main columns": "Colunas principais",
    "Maximum": "Máximo",
    "Mean": "Média",
    "Median": "Mediana",
    "Method": "Método",
    "Minimum": "Mínimo",
    "Model": "Modelo",
    "Normality p-value": "p-valor de normalidade",
    "Numeric columns described": "Colunas numéricas descritas",
    "Other values": "Outros valores",
    "Outliers": "Valores atípicos",
    "Outliers %": "Valores atípicos %",
    "Pairs compared": "Pares comparados",
    "Period": "Período",
    "Periods": "Períodos",
    "Precision": "Precisão",
    "Predicted": "Previsto",
    "Problem": "Problema",
    "Recall": "Revocação",
    "Recommended model": "Modelo recomendado",
    "Repeated %": "Repetidas %",
    "Repeated rows": "Linhas repetidas",
    "Row": "Linha",
    "Rows": "Linhas",
    "Rows %": "Linhas %",
    "Rows checked": "Linhas verificadas",
    "Rows grouped": "Linhas agrupadas",
    "Rows used": "Linhas usadas",
    "Rows with at least one empty cell": "Linhas com pelo menos uma célula vazia",
    "Severity": "Gravidade",
    "Shapiro-Wilk p-value": "p-valor de Shapiro-Wilk",
    "Silhouette": "Silhueta",
    "Skewness": "Assimetria",
    "Statistic": "Estatística",
    "Std. deviation": "Desvio padrão",
    "Strongest correlation": "Correlação mais forte",
    "Strongest pair": "Par mais forte",
    "Sum": "Soma",
    "Target": "Alvo",
    "Test": "Teste",
    "Test rows": "Linhas de teste",
    "Times": "Vezes",
    "Training rows": "Linhas de treino",
    "Training seconds": "Segundos de treino",
    "Type": "Tipo",
    "Upper fence": "Limite superior",
    "Valid values": "Valores válidos",
    "Value": "Valor",
    "p-value": "p-valor",
    "Number of groups tried": "Número de grupos testados",
    "IQRs beyond the quartile": "IQRs além do quartil",
    "Robust z-score": "Escore z robusto",
    "Fences per column": "Limites por coluna",
    # Métricas dos modelos (os nomes técnicos ficam: F1, RMSE, MAE, R²)
    "CV F1 (macro)": "F1 na validação cruzada (macro)",
    "CV RMSE": "RMSE na validação cruzada",
    "Test F1 (macro)": "F1 no teste (macro)",
    "Test MAE": "MAE no teste",
    "Test RMSE": "RMSE no teste",
    "Test R²": "R² no teste",
    "Test accuracy": "Acurácia no teste",
    "Test balanced accuracy": "Acurácia balanceada no teste",
    "{metric} std": "{metric} desvio padrão",
    # Valores escritos pelas ferramentas (não são dados do usuário)
    "Baseline (mean)": "Referência (média)",
    "Baseline (most common class)": "Referência (classe mais comum)",
    "Gradient boosting": "Gradient boosting",
    "Linear regression": "Regressão linear",
    "Logistic regression": "Regressão logística",
    "Random forest": "Floresta aleatória",
    "Welch's t-test": "Teste t de Welch",
    "Mann-Whitney U test": "Teste U de Mann-Whitney",
    "One-way ANOVA": "ANOVA de um fator",
    "Kruskal-Wallis test": "Teste de Kruskal-Wallis",
    "Chi-square test of independence": "Teste qui-quadrado de independência",
    "Fisher's exact test": "Teste exato de Fisher",
    "Pearson correlation": "Correlação de Pearson",
    "Spearman correlation": "Correlação de Spearman",
    "Cohen's d": "d de Cohen",
    "Eta squared": "Eta ao quadrado",
    "Rank-biserial r": "r bisserial de postos",
    "Cramér's V": "V de Cramér",
    "IQR fences": "Limites IQR",
    "Isolation Forest": "Isolation Forest",
    "Local Outlier Factor": "Local Outlier Factor",
    # Títulos de tabelas, gráficos e passos
    "Association between categories": "Associação entre categorias",
    "Column overview": "Visão geral das colunas",
    "Comparison by group": "Comparação por grupo",
    "Correlation ({method})": "Correlação ({method})",
    "Correlation between columns": "Correlação entre colunas",
    "Correlation of {a} and {b}": "Correlação entre {a} e {b}",
    "Correlation test": "Teste de correlação",
    "Counts of {a} and {b}": "Contagens de {a} e {b}",
    "Distribution of {column}": "Distribuição de {column}",
    "Empty cells per column": "Células vazias por coluna",
    "Group comparison": "Comparação entre grupos",
    "Groups (mean of each column)": "Grupos (média de cada coluna)",
    "Groups by {first} and {second}": "Grupos por {first} e {second}",
    "Groups of similar rows": "Grupos de linhas parecidas",
    "Highest mean {value}": "Maior média de {value}",
    "Change from first to last period ({label})": (
        "Variação do primeiro ao último período ({label})"
    ),
    "Mean {value}": "Média de {value}",
    "Mean {value} by {group}": "Média de {value} por {group}",
    "Missing values": "Valores ausentes",
    "Mixed types": "Tipos misturados",
    "Model comparison": "Comparação de modelos",
    "Models that predict {target}": "Modelos que preveem {target}",
    "Most common values": "Valores mais comuns",
    "Most common values of {column}": "Valores mais comuns de {column}",
    "Most important columns ({model})": "Colunas mais importantes ({model})",
    "Most repeated rows": "Linhas mais repetidas",
    "Normality": "Normalidade",
    "Outliers (IQR)": "Valores atípicos (IQR)",
    "Outliers (robust z-score)": "Valores atípicos (escore z robusto)",
    "Outliers by column (IQR)": "Valores atípicos por coluna (IQR)",
    "Outliers by column (robust z-score)": "Valores atípicos por coluna (escore z robusto)",
    "Predicted vs actual {target} (test rows)": "{target} previsto e real (linhas de teste)",
    "Results per class (recommended model)": "Resultados por classe (modelo recomendado)",
    "Summary statistics": "Estatísticas descritivas",
    "Text columns that are almost all numbers or dates": (
        "Colunas de texto que são quase só números ou datas"
    ),
    "Trend over time": "Tendência ao longo do tempo",
    "Typical rows": "Linhas típicas",
    "Unusual rows": "Linhas incomuns",
    "Unusual rows (Isolation Forest)": "Linhas incomuns (Isolation Forest)",
    "Unusual rows (LOF)": "Linhas incomuns (LOF)",
    "Unusual rows by {x} and {y} ({method})": "Linhas incomuns por {x} e {y} ({method})",
    "Group {number}": "Grupo {number}",
    "Significant at {alpha}": "Significativo a {alpha}",
    "{a} and {b}": "{a} e {b}",
    "{a} by {b}": "{a} por {b}",
    "{value} over time": "{value} ao longo do tempo",
    "{value} between {group} groups": "{value} entre os grupos de {group}",
    "{label} per {period}": "{label} por {period}",
    "{aggregation} of {value}": "{aggregation} de {value}",
    "{name} (z = {value})": "{name} (z = {value})",
    # Descrições das ferramentas (tela de agentes)
    "Checks the structure and quality of the data before anything else runs.": (
        "Confere a estrutura e a qualidade dos dados antes de qualquer outra coisa."
    ),
    "Count, mean, median, sum and range of a numeric column for each category.": (
        "Contagem, média, mediana, soma e faixa de uma coluna numérica em cada categoria."
    ),
    "Counts empty cells per column and rows with at least one empty cell.": (
        "Conta as células vazias por coluna e as linhas com pelo menos uma célula vazia."
    ),
    "Counts rows that are exact copies of another row and shows the most repeated.": (
        "Conta as linhas que são cópias exatas de outra e mostra as mais repetidas."
    ),
    "Counts the most common values of one category column.": (
        "Conta os valores mais comuns de uma coluna de categorias."
    ),
    "Chi-square (or Fisher) test between two category columns, with Cramér's V.": (
        "Teste qui-quadrado (ou de Fisher) entre duas colunas de categorias, com o V de Cramér."
    ),
    "Correlation between two numeric columns with its p-value (Pearson or Spearman).": (
        "Correlação entre duas colunas numéricas com o p-valor (Pearson ou Spearman)."
    ),
    "Finds groups of similar rows with K-Means, choosing the number of groups by the "
    "silhouette score.": (
        "Encontra grupos de linhas parecidas com K-Means, escolhendo o número de grupos "
        "pela silhueta."
    ),
    "Finds text columns whose values are almost all numbers or dates.": (
        "Encontra colunas de texto cujos valores são quase todos números ou datas."
    ),
    "How strongly pairs of numeric columns move together (not cause and effect).": (
        "Quanto pares de colunas numéricas variam juntos (não é causa e efeito)."
    ),
    "Lists every column with its stored type, filled and distinct counts.": (
        "Lista cada coluna com o tipo gravado e as contagens de preenchidos e distintos."
    ),
    "Mean, standard deviation, quartiles, range and skewness of numeric columns.": (
        "Média, desvio padrão, quartis, faixa e assimetria das colunas numéricas."
    ),
    "Rows in a much less dense region than their nearest neighbours.": (
        "Linhas numa região bem menos densa que a dos vizinhos mais próximos."
    ),
    "Rows that are unusual when all numeric columns are considered together.": (
        "Linhas incomuns quando todas as colunas numéricas são vistas juntas."
    ),
    "Shapiro-Wilk normality test, skewness and kurtosis of numeric columns.": (
        "Teste de normalidade de Shapiro-Wilk, assimetria e curtose das colunas numéricas."
    ),
    "Sums, averages or counts rows per day, week, month, quarter or year.": (
        "Soma, tira a média ou conta linhas por dia, semana, mês, trimestre ou ano."
    ),
    "Tests whether a numeric column differs between the groups of a category column. "
    "Picks t-test, Mann-Whitney, ANOVA or Kruskal-Wallis from the assumptions, and "
    "reports the effect size.": (
        "Testa se uma coluna numérica difere entre os grupos de uma coluna de categorias. "
        "Escolhe teste t, Mann-Whitney, ANOVA ou Kruskal-Wallis pelas premissas e informa "
        "o tamanho do efeito."
    ),
    "Values far from the median measured with the MAD, per column.": (
        "Valores longe da mediana, medidos pelo MAD, em cada coluna."
    ),
    "Values outside the boxplot fences (1.5 IQR beyond the quartiles), per column.": (
        "Valores fora dos limites do boxplot (1,5 IQR além dos quartis), em cada coluna."
    ),
    "Predicts a target column from the other columns. Detects classification or "
    "regression, compares linear, random forest and gradient boosting models against a "
    "baseline with 5-fold cross-validation, and ranks the most important columns.": (
        "Prevê uma coluna alvo a partir das outras. Detecta se é classificação ou regressão, "
        "compara modelos linear, floresta aleatória e gradient boosting com uma referência "
        "por validação cruzada em 5 partes, e ordena as colunas mais importantes."
    ),
    # Notas das ferramentas
    "A correlation shows that two columns move together; it does not prove cause.": (
        "Uma correlação mostra que duas colunas variam juntas; não prova causa."
    ),
    "Charts show the first {count} columns.": "Os gráficos mostram as {count} primeiras colunas.",
    "Classes with fewer than {count} rows were left out: {classes}.": (
        "Classes com menos de {count} linhas ficaram de fora: {classes}."
    ),
    "Columns with more than {count} values were tested on a random sample.": (
        "Colunas com mais de {count} valores foram testadas numa amostra aleatória."
    ),
    "Each group is described by the mean of every column.": (
        "Cada grupo é descrito pela média de cada coluna."
    ),
    "Empty cells were filled with the column median before the check.": (
        "As células vazias foram preenchidas com a mediana da coluna antes da verificação."
    ),
    "Fisher's exact test was used because some expected counts are below 5.": (
        "Usamos o teste exato de Fisher porque algumas contagens esperadas estão abaixo de 5."
    ),
    "Group variances differ (Levene), so a rank-based test was used.": (
        "As variâncias dos grupos diferem (Levene), então usamos um teste por postos."
    ),
    "Group variances look similar (Levene).": "As variâncias dos grupos parecem iguais (Levene).",
    "Groups chosen by the highest silhouette (from -1 to 1; higher = better separated).": (
        "Grupos escolhidos pela maior silhueta (de -1 a 1; maior = mais separados)."
    ),
    "High severity = more than 3 IQRs beyond the quartile (an extreme value).": (
        "Gravidade alta = mais de 3 IQRs além do quartil (um valor extremo)."
    ),
    "High severity = robust z-score of at least {value} (twice the threshold).": (
        "Gravidade alta = escore z robusto de pelo menos {value} (o dobro do limite)."
    ),
    "High severity = the 10% most unusual of the flagged rows.": (
        "Gravidade alta = os 10% mais incomuns entre as linhas marcadas."
    ),
    "Importance = how much the test score drops when a column is shuffled "
    "(permutation importance).": (
        "Importância = quanto a nota no teste cai quando uma coluna é embaralhada "
        "(importância por permutação)."
    ),
    "Means were compared because every group looks normal or has at least 30 values.": (
        "Comparamos médias porque todo grupo parece normal ou tem pelo menos 30 valores."
    ),
    "More than 20% of the expected counts are below 5; the test is less reliable.": (
        "Mais de 20% das contagens esperadas estão abaixo de 5; o teste é menos confiável."
    ),
    "No model beat the baseline: the other columns do not predict the target.": (
        "Nenhum modelo superou a referência: as outras colunas não preveem o alvo."
    ),
    "Not used to predict (dates, identifiers or constant columns): {columns}.": (
        "Não usadas para prever (datas, identificadores ou colunas constantes): {columns}."
    ),
    "Only the first {shown} of {total} numeric columns were tested.": (
        "Só as {shown} primeiras de {total} colunas numéricas foram testadas."
    ),
    "Only the first {shown} of {total} numeric columns were used.": (
        "Só as {shown} primeiras de {total} colunas numéricas foram usadas."
    ),
    "Only the {shown} largest of {total} groups were compared.": (
        "Só os {shown} maiores de {total} grupos foram comparados."
    ),
    "Pearson was used because both columns look normal.": (
        "Usamos Pearson porque as duas colunas parecem normais."
    ),
    "Random forest trees each learn from up to {count} sampled rows.": (
        "Cada árvore da floresta aleatória aprende com até {count} linhas sorteadas."
    ),
    "Random split keeping the share of each class (stratified): 20% of rows are the test set.": (
        "Divisão aleatória mantendo a proporção de cada classe (estratificada): 20% das "
        "linhas são o conjunto de teste."
    ),
    "Random split: 20% of rows are the test set.": (
        "Divisão aleatória: 20% das linhas são o conjunto de teste."
    ),
    "Ranks were compared because at least one small group does not look normal.": (
        "Comparamos postos porque pelo menos um grupo pequeno não parece normal."
    ),
    "Recommended = best cross-validation score; a simpler model is preferred when it is "
    "within one standard deviation of the best.": (
        "Recomendado = melhor nota na validação cruzada; um modelo mais simples é preferido "
        "quando fica a até um desvio padrão do melhor."
    ),
    "The model was not saved because this server has no space left for new files.": (
        "O modelo não foi salvo porque este servidor não tem mais espaço para arquivos novos."
    ),
    "Saved to the model registry as {target} version {version}.": (
        "Salvo no registro de modelos como {target} versão {version}."
    ),
    "Showing the last {shown} of {total} periods.": (
        "Mostrando os últimos {shown} de {total} períodos."
    ),
    "Showing the {shown} largest of {total} groups.": (
        "Mostrando os {shown} maiores de {total} grupos."
    ),
    "Showing the {shown} strongest of {total} pairs.": (
        "Mostrando os {shown} pares mais fortes de {total}."
    ),
    "Showing the {shown} most unusual of {total} rows.": (
        "Mostrando as {shown} linhas mais incomuns de {total}."
    ),
    "Showing the {shown} most common of {total} distinct values.": (
        "Mostrando os {shown} valores mais comuns de {total} distintos."
    ),
    "Skipped {columns}: at least half of the values are the same.": (
        "{columns} ficou de fora: pelo menos metade dos valores é igual."
    ),
    "Some groups have fewer than {count} values; the test is less reliable.": (
        "Alguns grupos têm menos de {count} valores; o teste é menos confiável."
    ),
    "Spearman was used because at least one column does not look normal.": (
        "Usamos Spearman porque pelo menos uma coluna não parece normal."
    ),
    "The chart '{title}' shows a random sample of {shown} of {total} points.": (
        "O gráfico '{title}' mostra uma amostra aleatória de {shown} de {total} pontos."
    ),
    "The silhouette is below 0.25: the groups are weak and may not be real.": (
        "A silhueta está abaixo de 0,25: os grupos são fracos e podem não ser reais."
    ),
    "Time-ordered split by {column}: the most recent 20% of rows are the test set.": (
        "Divisão pela ordem de {column}: os 20% de linhas mais recentes são o conjunto de teste."
    ),
    "Used a random sample of {shown} of {total} rows.": (
        "Usamos uma amostra aleatória de {shown} de {total} linhas."
    ),
    "{count} rows without {target} were left out.": "{count} linhas sem {target} ficaram de fora.",
    # Erros das ferramentas (aparecem como motivo de um passo que falhou)
    "Both columns need at least two different values.": (
        "As duas colunas precisam de pelo menos dois valores diferentes."
    ),
    "Choose two different columns.": "Escolha duas colunas diferentes.",
    "Column '{name}' does not exist.": "A coluna '{name}' não existe.",
    "Column '{name}' is {kind}; expected {accepted}.": (
        "A coluna '{name}' é {kind}; esperado: {accepted}."
    ),
    "Correlation needs at least two numeric columns.": (
        "A correlação precisa de pelo menos duas colunas numéricas."
    ),
    "Each column can have at most {count} different values.": (
        "Cada coluna pode ter no máximo {count} valores diferentes."
    ),
    "Each column needs at least two different values.": (
        "Cada coluna precisa de pelo menos dois valores diferentes."
    ),
    "Need at least two groups with {count} or more values of {value}.": (
        "São precisos pelo menos dois grupos com {count} ou mais valores de {value}."
    ),
    "Need at least {count} rows where both columns are filled.": (
        "São precisas pelo menos {count} linhas com as duas colunas preenchidas."
    ),
    "Need at least {count} rows to look for anomalies.": (
        "São precisas pelo menos {count} linhas para procurar anomalias."
    ),
    "Need at least {count} rows to look for groups.": (
        "São precisas pelo menos {count} linhas para procurar grupos."
    ),
    "Need at least {count} rows with {target} filled.": (
        "São precisas pelo menos {count} linhas com {target} preenchido."
    ),
    "No pair of numeric columns has enough values to compare.": (
        "Nenhum par de colunas numéricas tem valores suficientes para comparar."
    ),
    "No row has a usable date and value.": "Nenhuma linha tem data e valor utilizáveis.",
    "No row has both {a} and {b} filled.": "Nenhuma linha tem {a} e {b} preenchidos.",
    "The dataset has no numeric columns.": "O dataset não tem colunas numéricas.",
    "The date column cannot be the target.": "A coluna de data não pode ser o alvo.",
    "There are no columns left to predict from.": "Não sobrou nenhuma coluna para prever.",
    "There are no numeric columns with at least two different values.": (
        "Não há colunas numéricas com pelo menos dois valores diferentes."
    ),
    "{target} has {count} classes; the limit is {limit}.": (
        "{target} tem {count} classes; o limite é {limit}."
    ),
    "{target} needs at least two classes with enough rows.": (
        "{target} precisa de pelo menos duas classes com linhas suficientes."
    ),
    # Motor das análises
    "Invalid plan: {reason}": "Plano inválido: {reason}",
    "No language model is configured, so there is no written summary.": (
        "Nenhum modelo de linguagem está configurado, então não há resumo escrito."
    ),
    "No reason was recorded.": "Nenhum motivo foi registrado.",
    "No task could be completed.": "Nenhum passo pôde ser concluído.",
    "Skipped because {tasks} did not complete.": "Pulado porque {tasks} não terminou.",
    "The AI plan could not be used, so the standard plan for this type was run.": (
        "O plano da IA não pôde ser usado, então rodamos o plano padrão deste tipo."
    ),
    "The analysis failed because of an unexpected error.": (
        "A análise falhou por causa de um erro inesperado."
    ),
    "The analysis stopped because the server restarted. Run it again.": (
        "A análise parou porque o servidor reiniciou. Rode de novo."
    ),
    "The dataset version is missing.": "A versão do dataset não existe mais.",
    "The language model budget for this analysis ({budget} tokens) ran out, so the "
    "remaining steps have no written explanation and there is no written summary.": (
        "O orçamento do modelo de linguagem desta análise ({budget} tokens) acabou, então os "
        "passos restantes não têm explicação escrita e não há resumo escrito."
    ),
    "The task failed because of an unexpected error.": (
        "O passo falhou por causa de um erro inesperado."
    ),
    "The task needed more memory than the limit of {mb} MB and was stopped.": (
        "O passo precisou de mais memória que o limite de {mb} MB e foi interrompido."
    ),
    "The task stopped unexpectedly.": "O passo parou de forma inesperada.",
    "The task took longer than {seconds} seconds and was stopped.": (
        "O passo demorou mais de {seconds} segundos e foi interrompido."
    ),
    "The written summary could not be generated.": "Não foi possível gerar o resumo escrito.",
    "The written summary was left out because it used numbers that are not in the results.": (
        "O resumo escrito ficou de fora porque usava números que não estão nos resultados."
    ),
    # Perfil e processamento dos datasets
    "{count} fully repeated row(s).": "{count} linha(s) totalmente repetida(s).",
    "{percent}% of the values are empty.": "{percent}% dos valores estão vazios.",
    "Every filled value is the same.": "Todos os valores preenchidos são iguais.",
    "Every row has a different value; it looks like an identifier.": (
        "Cada linha tem um valor diferente; parece um identificador."
    ),
    "Processing stopped because the server restarted. Upload the file again.": (
        "O processamento parou porque o servidor reiniciou. Envie o arquivo de novo."
    ),
    "The cleaning stopped because the server restarted. Run it again.": (
        "A limpeza parou porque o servidor reiniciou. Rode de novo."
    ),
    "The file could not be processed because of an unexpected error.": (
        "Não foi possível processar o arquivo por causa de um erro inesperado."
    ),
    "The cleaning failed because of an unexpected error.": (
        "A limpeza falhou por causa de um erro inesperado."
    ),
    "The cleaning cannot run as described.": "A limpeza não pode rodar como foi descrita.",
    "The cleaning would leave no rows; nothing was saved.": (
        "A limpeza não deixaria nenhuma linha; nada foi salvo."
    ),
    "The base version no longer exists.": "A versão de partida não existe mais.",
    "Spreadsheets with macros are not accepted.": "Planilhas com macros não são aceitas.",
    "The JSON must be a list of objects, one per table row.": (
        "O JSON precisa ser uma lista de objetos, um por linha da tabela."
    ),
    "The file does not look like a text {format} file.": (
        "O arquivo não parece um arquivo {format} de texto."
    ),
    "The file has more than the {limit} column limit.": (
        "O arquivo passa do limite de {limit} colunas."
    ),
    "The file has more than the {limit} row limit.": "O arquivo passa do limite de {limit} linhas.",
    "The file has no data rows.": "O arquivo não tem linhas de dados.",
    "The file is not a valid .xlsx spreadsheet.": "O arquivo não é uma planilha .xlsx válida.",
    "The file is not a valid Parquet file.": "O arquivo não é um Parquet válido.",
    "The spreadsheet is too large once unpacked (limit {limit} MB).": (
        "A planilha fica grande demais quando descompactada (limite de {limit} MB)."
    ),
    "The {format} file could not be read.": "Não foi possível ler o arquivo {format}.",
    # Limpeza
    "'{column}' holds dates; use a date such as 2026-01-31.": (
        "'{column}' guarda datas; use uma data como 2026-01-31."
    ),
    "'{column}' holds text; the value must be a non-empty text.": (
        "'{column}' guarda texto; o valor precisa ser um texto não vazio."
    ),
    "'{column}' holds true/false values.": "'{column}' guarda valores verdadeiro/falso.",
    "'{column}' is numeric; the value must be a number.": (
        "'{column}' é numérica; o valor precisa ser um número."
    ),
    "A cleaning can have at most {count} steps.": "Uma limpeza pode ter no máximo {count} passos.",
    "A dataset can have at most {count} versions.": (
        "Um dataset pode ter no máximo {count} versões."
    ),
    "Another cleaning is still running.": "Outra limpeza ainda está rodando.",
    "Step {number} ({operation}): {problem}": "Passo {number} ({operation}): {problem}",
    "a value is only used with the method 'value', not '{method}'.": (
        "um valor só é usado com o método 'value', não '{method}'."
    ),
    "at least one column must remain.": "pelo menos uma coluna precisa ficar.",
    "choose the value to fill empty cells with.": (
        "escolha o valor para preencher as células vazias."
    ),
    "column '{column}' has no values to compute the fill.": (
        "a coluna '{column}' não tem valores para calcular o preenchimento."
    ),
    "column '{column}' is {kind}, not text.": "a coluna '{column}' é {kind}, não texto.",
    "column {columns} does not exist at this step.": "a coluna {columns} não existe neste passo.",
    "columns {columns} do not exist at this step.": "as colunas {columns} não existem neste passo.",
    "there are no text columns to trim.": "não há colunas de texto para tirar espaços.",
    "the {method} needs a numeric column; '{column}' is {kind}.": (
        "a {method} precisa de uma coluna numérica; '{column}' é {kind}."
    ),
    # Previsões
    "Ignored columns the model does not use: {columns}.": (
        "Colunas ignoradas, que o modelo não usa: {columns}."
    ),
    "Missing column: {name}.": "Coluna ausente: {name}.",
    "Row {row}, {column}: {value} is not a number.": (
        "Linha {row}, {column}: {value} não é um número."
    ),
    "Row {row}, {column}: {value} is not a finite number.": (
        "Linha {row}, {column}: {value} não é um número finito."
    ),
    "Row {row}, {column}: {value} is not true or false.": (
        "Linha {row}, {column}: {value} não é verdadeiro nem falso."
    ),
    "Row {row}, {column}: {value} is not a single value.": (
        "Linha {row}, {column}: {value} não é um valor único."
    ),
    "{column}: {value} is not a number.": "{column}: {value} não é um número.",
    "{column}: {value} is not a finite number.": "{column}: {value} não é um número finito.",
    "{column}: {value} is not true or false.": "{column}: {value} não é verdadeiro nem falso.",
    "{column}: {value} is not a single value.": "{column}: {value} não é um valor único.",
    "{column}: the model never saw {values} in training, so they count as an unknown category.": (
        "{column}: o modelo nunca viu {values} no treino, então contam como categoria desconhecida."
    ),
    "{column}: the model never saw {values} and others in training, so they count as an "
    "unknown category.": (
        "{column}: o modelo nunca viu {values} e outros no treino, então contam como "
        "categoria desconhecida."
    ),
    "Some values do not match what the model expects.": (
        "Alguns valores não batem com o que o modelo espera."
    ),
    "The file could not be read as a CSV with a header row.": (
        "Não foi possível ler o arquivo como um CSV com linha de cabeçalho."
    ),
    "The file has no rows to predict.": "O arquivo não tem linhas para prever.",
    "The file has {count} rows; the limit is {limit}.": (
        "O arquivo tem {count} linhas; o limite é {limit}."
    ),
    "The file must be a CSV saved as UTF-8.": "O arquivo precisa ser um CSV salvo em UTF-8.",
    "The model file could not be opened. Train the model again.": (
        "Não foi possível abrir o arquivo do modelo. Treine o modelo de novo."
    ),
    "The file is larger than the limit.": "O arquivo passa do limite.",
    "The file is larger than {limit} MB.": "O arquivo tem mais de {limit} MB.",
    # Relatório em PDF
    "Data quality report": "Relatório de qualidade dos dados",
    "Exploratory analysis report": "Relatório de análise exploratória",
    "Statistical analysis report": "Relatório de análise estatística",
    "Anomaly detection report": "Relatório de detecção de anomalias",
    "Machine learning report": "Relatório de machine learning",
    "Analysis report": "Relatório da análise",
    "DataMind AI report": "Relatório do DataMind AI",
    "Page": "Página",
    "of": "de",
    "Project": "Projeto",
    "Dataset": "Dataset",
    "version": "versão",
    "Started": "Início",
    "Finished": "Fim",
    "Summary": "Resumo",
    "Highlights": "Destaques",
    "Problems": "Problemas",
    "Yes": "Sim",
    "No": "Não",
    "Every number in this summary was checked against the calculated results.": (
        "Cada número deste resumo foi conferido com os resultados calculados."
    ),
    "No written summary for this analysis.": "Esta análise não tem resumo escrito.",
    "Showing the first {shown} rows; {hidden} more are in the CSV download.": (
        "Mostrando as {shown} primeiras linhas; mais {hidden} estão no download em CSV."
    ),
    "Charts are available in the web report: {titles}.": (
        "Os gráficos estão no relatório na web: {titles}."
    ),
    "Data engineer": "Engenheiro de dados",
    "Data analyst": "Analista de dados",
    "Statistician": "Estatístico",
    "Anomaly detector": "Detector de anomalias",
    "ML engineer": "Engenheiro de ML",
    # Erros da API
    "A CSV download needs the step (task) and the table number.": (
        "Um download em CSV precisa do passo e do número da tabela."
    ),
    "A required service is unavailable.": "Um serviço necessário está indisponível.",
    "An account with this email already exists.": "Já existe uma conta com este email.",
    "An analysis of this dataset is already running.": ("Já há uma análise deste dataset rodando."),
    "An unexpected error occurred.": "Ocorreu um erro inesperado.",
    "Analysis not found.": "Análise não encontrada.",
    "Authentication is required.": "É preciso entrar.",
    "Column '{name}' does not exist in this dataset.": (
        "A coluna '{name}' não existe neste dataset."
    ),
    "Column '{name}' is {kind}; choose a numeric or category column.": (
        "A coluna '{name}' é {kind}; escolha uma coluna numérica ou de categorias."
    ),
    "Conversation not found.": "Conversa não encontrada.",
    "Dataset not found.": "Dataset não encontrado.",
    "Free-text questions need a language model, and none is configured.": (
        "Perguntas livres precisam de um modelo de linguagem, e nenhum está configurado."
    ),
    "Invalid email or password.": "Email ou senha inválidos.",
    "The invite code is incorrect.": "O código de convite está incorreto.",
    "This address only answers to the DataMind site.": (
        "Este endereço só responde ao site do DataMind."
    ),
    "Invalid value": "Valor inválido",
    "Missing or invalid CSRF token.": "Token CSRF ausente ou inválido.",
    "Model not found.": "Modelo não encontrado.",
    "Password recovery is not available: no e-mail service is configured.": (
        "A recuperação de senha não está disponível: nenhum serviço de email está configurado."
    ),
    "Project not found.": "Projeto não encontrado.",
    "Report not found.": "Relatório não encontrado.",
    "Session not found.": "Sessão não encontrada.",
    "Table not found.": "Tabela não encontrada.",
    "The access token is invalid or expired.": "O token de acesso é inválido ou expirou.",
    "The analysis has already finished.": "A análise já terminou.",
    "The current password is incorrect.": "A senha atual está incorreta.",
    "The dataset is not ready yet.": "O dataset ainda não está pronto.",
    "The dataset version cannot be used.": "A versão do dataset não pode ser usada.",
    "The file is empty.": "O arquivo está vazio.",
    "The file is larger than the {limit} MB limit.": "O arquivo passa do limite de {limit} MB.",
    "This server has no space left for new files.": (
        "Este servidor não tem mais espaço para arquivos novos."
    ),
    "The file must have a name.": "O arquivo precisa ter um nome.",
    "The password is too repetitive.": "A senha é repetitiva demais.",
    "The password must have at least {count} characters.": (
        "A senha precisa ter pelo menos {count} caracteres."
    ),
    "The password must not be blank.": "A senha não pode ficar em branco.",
    "The password must not contain your email address.": (
        "A senha não pode conter seu endereço de email."
    ),
    "The request conflicts with the current state of the resource.": (
        "O pedido conflita com o estado atual do recurso."
    ),
    "The request contains invalid data.": "O pedido tem dados inválidos.",
    "The request could not be processed.": "Não foi possível processar o pedido.",
    "The requested resource was not found.": "O recurso pedido não foi encontrado.",
    "The session has expired.": "A sessão expirou.",
    "The session is no longer valid.": "A sessão não é mais válida.",
    "The session was refreshed by another request. Retry with the new credentials.": (
        "A sessão foi renovada por outro pedido. Tente de novo com as novas credenciais."
    ),
    "The target column cannot be used.": "A coluna alvo não pode ser usada.",
    "This password reset link is invalid or has expired.": (
        "Este link de redefinição de senha é inválido ou expirou."
    ),
    "This version does not belong to the dataset.": "Esta versão não pertence ao dataset.",
    "Too many requests. Try again in {wait}.": "Pedidos demais. Tente de novo em {wait}.",
    "Too many requests. Try again later.": "Pedidos demais. Tente de novo mais tarde.",
    "{count} seconds": "{count} segundos",
    "{count} minutes": "{count} minutos",
    "Unsupported format. Upload a CSV, XLSX, Parquet or JSON file.": (
        "Formato não aceito. Envie um arquivo CSV, XLSX, Parquet ou JSON."
    ),
    "Version {number} is not ready.": "A versão {number} não está pronta.",
    "Version {number} of this dataset was not found.": (
        "A versão {number} deste dataset não foi encontrada."
    ),
    "You already have a project with this name.": "Você já tem um projeto com este nome.",
    "You do not have permission to perform this action.": (
        "Você não tem permissão para fazer isso."
    ),
    "New conversation": "Nova conversa",
}


# Palavras soltas em minúsculas que as ferramentas usam como valor ("high",
# "month"). Ficam à parte porque também são valores comuns em dados de
# usuários: só são traduzidas onde se sabe que o texto veio da ferramenta.
PT_WORDS: dict[str, str] = {
    "classification": "classificação",
    "regression": "regressão",
    "clustering": "agrupamento",
    "high": "alta",
    "medium": "média",
    "number": "número",
    "date": "data",
    "day": "dia",
    "week": "semana",
    "month": "mês",
    "quarter": "trimestre",
    "year": "ano",
    "mean": "média",
    "median": "mediana",
    "mode": "moda",
}

# Valores do campo "Effect size". Ficam fora de ``PT_WORDS`` por dois motivos:
# "small" e "large" também podem ser dados da pessoa (tamanho de uma roupa), e
# aqui "medium" é "médio" (o tamanho), não "média" (a gravidade).
PT_EFFECT_SIZES: dict[str, str] = {
    "negligible": "desprezível",
    "small": "pequeno",
    "medium": "médio",
    "large": "grande",
}


# --- Tradução ----------------------------------------------------------------------

_PLACEHOLDER = re.compile(r"\{(\w+)\}")
# Um número escrito em inglês: 1,234  0.25  -3.5  12.5%
_ENGLISH_NUMBER = re.compile(r"-?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?|-?\d+\.\d+%?")
# Um modelo só entra na busca se tiver texto fixo suficiente; "{a}: {b}" casaria
# com quase tudo e trocaria pedaços de dados do usuário.
_MIN_FIXED_TEXT = 4
# Partes que são valores dos dados: entram na frase como a pessoa escreveu.
_DATA_PARTS = {"classes"}


@cache
def _templates() -> list[tuple[re.Pattern[str], str]]:
    """Os modelos com marcadores, viram expressões regulares (uma vez só).

    Os mais específicos (mais texto fixo) vêm primeiro: "Correlation of {a} and
    {b}" precisa ganhar de "{a} and {b}".
    """
    found = []
    for english, portuguese in PT.items():
        if "{" not in english:
            continue
        fixed = _PLACEHOLDER.sub("", english)
        if len(fixed) < _MIN_FIXED_TEXT:
            continue
        pattern = ""
        for piece in re.split(r"(\{\w+\})", english):
            name = _PLACEHOLDER.fullmatch(piece)
            pattern += f"(?P<{name.group(1)}>.+?)" if name else re.escape(piece)
        found.append((len(fixed), re.compile(pattern, re.DOTALL), portuguese))
    found.sort(key=lambda item: -item[0])
    return [(regex, portuguese) for _, regex, portuguese in found]


def portuguese_number(text: str) -> str:
    """1,234.5 -> 1.234,5 (troca os separadores de milhar e de decimal)."""
    return text.replace(",", "\0").replace(".", ",").replace("\0", ".")


def localize(
    text: str, locale: Locale, protected: Collection[str] = (), *, words: bool = False
) -> str:
    """Devolve ``text`` no idioma pedido; o que não está no catálogo fica igual.

    ``protected``: textos que nunca mudam (os nomes das colunas do dataset).
    ``words``: também traduz as palavras soltas de ``PT_WORDS``; use só onde o
    texto com certeza veio de uma ferramenta.
    """
    if locale == "en" or not text or text in protected:
        return text
    exact = PT.get(text) or (PT_WORDS.get(text) if words else None)
    if exact is not None:
        return exact
    for regex, portuguese in _templates():
        match = regex.fullmatch(text)
        if match is None:
            continue
        parts = {}
        for name, value in match.groupdict().items():
            if name in _DATA_PARTS:
                parts[name] = value
            elif _ENGLISH_NUMBER.fullmatch(value):
                parts[name] = portuguese_number(value)
            else:
                # Uma parte pode ser outra frase do catálogo ("Mean of preco").
                parts[name] = localize(value, locale, protected, words=True)
        return portuguese.format(**parts)
    # Fora do catálogo, mas um número em inglês ainda ganha o formato brasileiro.
    if _ENGLISH_NUMBER.fullmatch(text):
        return portuguese_number(text)
    return text
