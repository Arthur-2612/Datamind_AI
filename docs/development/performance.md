# Desempenho com datasets grandes

Medições do caminho de um dataset grande (ADR-0019, item 7.6). Só mudamos o
código onde a medição mostrou um problema; cada mudança tem um comentário no
código apontando para esta página.

## Como medir

```bash
cd backend
uv run python scripts/benchmark.py                 # 100 mil, 1 milhão e 5 milhões de linhas
uv run python scripts/benchmark.py --rows 100000   # um tamanho só
```

O script gera um CSV sintético de 20 colunas (12 numéricas, 5 categorias, 2
datas e 1 identificador) e mede três etapas, cada uma num processo novo:

- **ingest**: ler o CSV, normalizar e gravar o Parquet, como no upload;
- **profile**: calcular o perfil do dataset;
- **analysis**: ler o Parquet e rodar as ferramentas dos planos fixos de análise
  exploratória e de anomalias. As ferramentas pesadas rodam no processo
  isolado, com amostra de até `HEAVY_TOOL_MAX_ROWS` linhas.

A memória é o pico de memória residente (`ru_maxrss`) do processo da etapa ou de
um processo filho dele, o que for maior. O processo vazio, com o pandas
carregado, usa cerca de 99 MB.

Máquina das medições: 4 vCPUs Intel Xeon 2,30 GHz e 15 GB de RAM (o contêiner de
desenvolvimento), em 21/12/2026. Em outra máquina os números mudam; compare
sempre na mesma.

## Resultados depois das correções

| Linhas    | CSV    | Etapa    | Segundos | Pico de memória (MB) |
| --------- | ------ | -------- | -------: | -------------------: |
| 100.000   | 14 MB  | ingest   |      0,3 |                  179 |
| 100.000   | 14 MB  | profile  |      0,3 |                  211 |
| 100.000   | 14 MB  | analysis |     11,0 |                  379 |
| 1.000.000 | 138 MB | ingest   |      2,2 |                  514 |
| 1.000.000 | 138 MB | profile  |      2,3 |                  679 |
| 1.000.000 | 138 MB | analysis |     17,2 |                  801 |
| 5.000.000 | 693 MB | ingest   |      9,1 |                2.082 |
| 5.000.000 | 693 MB | profile  |      8,9 |                2.752 |
| 5.000.000 | 693 MB | analysis |     41,0 |                3.171 |

## O que a medição encontrou e o que mudou

| Problema medido                                                                                                                                           | Antes                        | Depois    | Mudança                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local Outlier Factor em 100 mil linhas e 13 colunas                                                                                                       | 140 s                        | 4,5 s     | `algorithm="brute"` (distâncias por multiplicação de matrizes). Mesmos escores: diferença máxima de 1e-15.                                                 |
| `iqr_outliers` em 5 milhões de linhas                                                                                                                     | 55,5 s                       | 6,2 s     | A explicação ("Main columns") é montada só para as 20 linhas mostradas, não para as centenas de milhares marcadas. Vale para todos os métodos de anomalia. |
| Memória extra de `iqr_outliers` em 5 milhões de linhas                                                                                                    | +2.662 MB                    | +1.305 MB | A distância em IQRs é calculada só nas linhas marcadas, e o z-score robusto só nas linhas mostradas.                                                       |
| Processo das ferramentas pesadas lia o Parquet inteiro antes de sortear a amostra, e fora do limite de memória (o limite só é aplicado depois da leitura) | 2.057 MB                     | 192 MB    | `read_sample` lê um grupo de linhas por vez e guarda só as sorteadas. Mesmo tempo (0,7 s).                                                                 |
| Normalização na ingestão de 5 milhões de linhas (laço em Python sobre cada texto)                                                                         | 21,2 s                       | 2,4 s     | Colunas que já são texto (o pandas 3 lê CSV assim) são convertidas e conferidas de forma vetorizada; o laço fica só para colunas mistas de JSON.           |
| Cópia da tabela inteira na normalização                                                                                                                   | pico de 3.264 MB na ingestão | 2.082 MB  | `copy(deep=False)`: com copy-on-write do pandas 3, a cópia rasa já protege o DataFrame de quem chamou.                                                     |

Efeito nas etapas, em 5 milhões de linhas: a ingestão foi de 27,5 s e 3.264 MB
para 9,1 s e 2.082 MB; a análise foi de 99,1 s para 41,0 s, e o pico de memória
de 4,5 GB para 3,2 GB. Na primeira medição, com 100 mil linhas, a análise levava
109 s por causa do Local Outlier Factor; agora leva 11 s.

## O que não mudamos, e por quê

- **Leitura do Parquet para o perfil e a análise**: o pico é cerca do dobro da
  tabela em memória (933 MB viram cerca de 2 GB durante a conversão do Arrow para
  o pandas). Ler com `self_destruct` economizou só 80 MB; não compensa a
  complexidade.
- **Linhas repetidas** (`duplicated`): usa cerca de 500 MB a 1 GB extras em 5
  milhões de linhas. A alternativa barata seria comparar hashes, mas uma colisão
  contaria uma linha errada, e a plataforma não mostra número aproximado como se
  fosse exato.
- **Ferramentas leves na tabela inteira**: estatísticas, correlação e anomalias
  simples continuam usando todas as linhas, para que os números sejam exatos.
  Só as ferramentas pesadas usam amostra, e o resultado delas avisa ("Used a
  random sample of 100,000 of 5,000,000 rows.").

## O que isso significa para a implantação

Com o limite padrão de 5 milhões de linhas (`DATASET_MAX_ROWS`), um dataset de
20 colunas precisa de cerca de 3,2 GB de memória no processo da API durante uma
análise, mais o processo isolado das ferramentas pesadas (até
`HEAVY_TOOL_MEMORY_MB`, 2 GB por padrão). Datasets mais largos usam mais. Se a
máquina tiver pouca memória, reduza `DATASET_MAX_ROWS` ou
`DATASET_MAX_COLUMNS` (veja `limits.md`).
