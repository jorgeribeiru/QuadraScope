# Projeto 2 · Relatório de Agrupamento (Partes 1, 2 e 3)

O Projeto 2 integra o QuadraScope em quatro áreas navegáveis e compartilháveis por URL, mantendo o Projeto 1 inalterado:

- `/projeto-2` — **Partes 1 e 2 · Atlanta e Houston** (149 observações time-partida, 75 de Atlanta e 74 de Houston).
- `/projeto-2/liga` — **Parte 3 · Liga completa** (30 perfis médios, um por franquia da NBA, agregados dos 2.238 registros entre 21/10/2025 e 29/03/2026).
- `/projeto-2/comparacao` — **Comparação dos 5 métodos** para tomada de decisão (tabela padronizada, gráfico Silhueta × Cobertura, matriz ARI 5×5 e distribuição de tamanhos/ruído).
- `/projeto-2/teoria` — **Teoria e matemática dos 5 algoritmos**, justificativa da stack FastAPI + React e decisões metodológicas.

## Execução local

Após `make install` na primeira instalação, execute da raiz do projeto:

```bash
make run
```

O comando gera e valida os artefatos dos Projetos 1 e 2 e inicia a API (`http://127.0.0.1:8000/docs`) e o frontend (`http://127.0.0.1:5173`). As seleções são preservadas na URL, por exemplo:

- `/projeto-2?algoritmo=kmeans&config=3&time=1610612745&variavel=REB&variavelY=PTS`
- `/projeto-2/liga?algoritmo=hierarchical&config=3&time=1610612745&variavel=REB`
- `/projeto-2/comparacao?recorte=league`

## Métodos e calibração

Em ambos os recortes, os cinco algoritmos são ajustados offline (sob `threadpool_limits(limits=1)`) sobre as sete variáveis padronizadas por Z-score (`PTS`, `REB`, `AST`, `STL`, `BLK`, `PF` e `FG3M`), preservando as unidades originais para gráficos e tabelas. Os clusters válidos são numerados de `1` a `m` em ordem decrescente de `PTS` médio; o ruído do DBSCAN permanece em `-1`.

| Algoritmo | Recorte `focus` ($n=149$) | Recorte `league` ($n=30$) | Notas metodológicas |
| --- | --- | --- | --- |
| **K-Means** | $K \in \{2, 3, 4\}$ (`k-means++`, `n_init=30`, `random_state=42`) | $K \in \{2, 3, 4\}$ | Recomendado no recorte `focus` ($K=2$, silhueta `0,1932`, estab. subamostra `0,9328`). |
| **Hierarchical (Ward)** | $K \in \{2, 3, 4\}$ (`linkage="ward"`, `euclidean`) | $K \in \{2, 3, 4\}$ | Determinístico; recomendado no recorte `league` ($K=3$, silhueta `0,1765`, estab. subamostra `0,7891`). Exporta histórico de fusões Ward. |
| **DBSCAN** | Grade `(1.6, 5)`, `(1.6, 6)`, `(1.8, 5)`, `(1.8, 6)`, `(2.0, 5)` | Grade `(1.8, 2)`, `(1.8, 3)`, `(2.0, 2)`, `(2.0, 4)`, `(2.2, 3)` | Reporta cobertura, ruído, curva $k$-dist e explicação de silhueta indefinida quando $< 2$ grupos válidos (`eps=2.0, ms=5` em foco; `eps=2.2, ms=3` na liga). |
| **GMM** | $K \in \{2, 3, 4\}$, `covariance_type="tied"` | $K \in \{2, 3, 4\}$, `covariance_type="diag"` | Evita superajuste em 7D; reporta BIC, AIC, log-verossimilhança e confiança posterior média. |
| **Spectral** | $K \in \{2, 3, 4\}$, `nearest_neighbors` (`n_neighbors=10`) | $K \in \{2, 3, 4\}$, `nearest_neighbors` (`n_neighbors=8`) | Grafo k-NN validado como totalmente conexo em ambos os recortes. |

## Build, validação e API HTTP

- `make data-build` publica o release do Projeto 1 e o release multi-arquivo do Projeto 2 em `data/processed/projeto-2/releases/<id>/` (`manifest.json`, `summary.json`, `focus/<alg>.json`, `league/<alg>.json`).
- `make data-validate` e `make data-reproduce` validam hashes, consistência científica e reprodutibilidade bit-a-bit de ambos os projetos.
- `make report-audit` executa auditoria independente direto do CSV original para o Projeto 1 (`verify_report`) e Projeto 2 (`verify_project2`).
- Rotas HTTP sob `/api/projeto-2/v1` (todas readonly, com `ETag`/`304`, validação `422` e isolamento `503`):
  - `GET /api/projeto-2/v1/meta`
  - `GET /api/projeto-2/v1/clustering?scope=focus|league&algorithm=...&config=...`
  - `GET /api/projeto-2/v1/comparison?scope=focus|league`
- `make api-contracts` exporta `docs/api/openapi.json` e regenera `frontend/src/generated/api.ts`.
- `make deploy-prepare` empacota os artefatos pré-computados dos Projetos 1 e 2 e os rewrites SPA sem incluir `scikit-learn` ou `pyarrow` no runtime.
