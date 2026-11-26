# Plano de implementação do Projeto 2

O Projeto 2 amplia o QuadraScope com um relatório interativo de agrupamento, seguindo o enunciado do Projeto 2 de Laboratório de Ciência de Dados da UFAPE (2026.2). Os dois relatórios farão parte da mesma aplicação. Este documento registra o plano aprovado. As rotas e funcionalidades do Projeto 2 descritas aqui são previstas.

## Escopo e unidade de análise

| Parte do enunciado | Unidade de análise | Métodos |
| --- | --- | --- |
| Parte 1 · Atlanta e Houston | 149 observações time-partida, com 75 de Atlanta e 74 de Houston | K-Means |
| Parte 2 · Atlanta e Houston | O mesmo conjunto de 149 observações time-partida | Hierarchical Clustering, DBSCAN, Gaussian Mixture Model (GMM) e Spectral Clustering, com comparação dos cinco métodos |
| Parte 3 · Liga | 30 perfis, um por equipe, calculados pelas médias por jogo das sete variáveis | Os cinco métodos e a comparação entre eles |

Nas Partes 1 e 2, cada configuração é ajustada conjuntamente aos jogos de Atlanta e Houston. Cada observação representa o desempenho de um time numa partida. Nos confrontos diretos, há uma observação para cada equipe. O seletor de time filtra a exibição dentro dos mesmos grupos. O seletor de variável muda a visualização. Cada ajuste usa as sete variáveis exigidas pelo enunciado (PTS, REB, AST, STL, BLK, PF e FG3M).

Na Parte 3, cada equipe tem o mesmo peso no agrupamento. Seus jogos dão contexto aos perfis e alimentam as visualizações temporais. O CSV contém 2.238 registros time-partida, 1.119 partidas distintas e de 74 a 76 jogos por equipe no período observado, de 21/10/2025 a 29/03/2026. As sete variáveis estão preenchidas em todos os registros. [CSV original](../../data/raw/stats_times_regular_final.csv) · [Proveniência](../data/provenance.md)

## Separação dos relatórios

| Camada | Implementação prevista |
| --- | --- |
| Navegação | Manter as URLs atuais do Projeto 1 e identificar os dois relatórios na navegação. Introduzir a entrada `/projeto-2` com áreas para Atlanta e Houston, liga, comparação de métodos e teoria. |
| API | Preservar os contratos em `/api/v1`. Publicar os resultados de agrupamento em `/api/projeto-2/v1`, com parâmetros, contratos e consultas próprios. Cada relatório mantém sua seleção de filtros. |
| Pipeline | Compartilhar a ingestão, a auditoria da base e o registro de métricas. Gerar os resultados de agrupamento offline em Python, com artefatos e manifesto próprios que registrem o hash da fonte, versões e parâmetros. O DBSCAN de anomalias do Projeto 1 mantém sua configuração. |
| Publicação | Empacotar os dois relatórios na mesma aplicação FastAPI + React, com links diretos para avaliação. Ajustar o empacotamento e o roteamento da SPA para suportar recarga das novas páginas. Manter `make run` como comando único de execução local após a instalação. |

## Padrões do Projeto 1 a seguir

A implementação deve seguir a arquitetura e as convenções já adotadas no QuadraScope. Cada etapa usa as camadas, componentes e comandos existentes. O código específico de agrupamento entra nas camadas correspondentes. [Arquitetura do QuadraScope](../architecture/architecture.md)

| Área | Padrão a aplicar ao Projeto 2 |
| --- | --- |
| Núcleo científico | Colocar a preparação de perfis, o ajuste dos modelos, as métricas de avaliação e as interpretações em `backend/analytics/`, como funções testáveis sem HTTP. Reutilizar a base canônica validada, o registro de métricas e as rotinas de estatística descritiva onde preservarem o significado dos resultados. Manter o ajuste dos modelos no processamento offline. |
| Artefatos | Usar `backend/artifacts/` para contratos Pydantic, validação de consistência e hashes, comparação de builds independentes e promoção atômica do release de agrupamento. Seguir o padrão de repositório em `backend/repositories/` para carregar um snapshot validado de leitura. [Artefatos e reprodução](artifacts.md) |
| API | Integrar as novas rotas à mesma aplicação FastAPI, com parâmetros validados e serviços em `backend/app/`. Seguir as convenções existentes de metadados, erros, ETag e identidade de cache por release e seleção. Uma indisponibilidade dos artefatos de agrupamento deve ser tratada pelas rotas de dados do Projeto 2, mantendo o Projeto 1 acessível quando seu próprio release estiver válido. Regenerar os tipos TypeScript pelo fluxo `make api-contracts`. [API e contratos](api.md) |
| Frontend | Usar a organização de `frontend/src/` para rotas, páginas, componentes e consultas. Reutilizar o layout, a tipografia, os componentes de navegação, tabelas, formatação e estados de carregamento, vazio e erro. Seguir React Router para seleções compartilháveis por URL e TanStack Query para cache por release, algoritmo, configuração e seleção. Manter o comportamento de foco por teclado, os layouts responsivos e as alternativas tabulares dos gráficos. [Frontend e acessibilidade](frontend.md) |
| Verificação e deploy | Integrar os novos artefatos, contratos e verificações ao Makefile e à CI existentes. Cobrir a ciência e a API com pytest, as interações relevantes com Vitest e os fluxos dos dois relatórios com Playwright usando dados reais. Usar o empacotamento FastAPI + SPA e verificar a candidata na Vercel antes de promover a publicação. [Fluxo de entrega](delivery.md) |

## Etapas e critérios de aceite

### 1. Criar a área do Projeto 2

- Registrar o commit de referência do Projeto 1. Introduzir a entrada do Projeto 2, os links entre os relatórios e o contrato de sua API usando as camadas e componentes existentes.
- Executar as verificações de regressão do Projeto 1 e conferir recarga de URLs, filtros, respostas da API e navegação por teclado.

### 2. Implementar K-Means para Atlanta e Houston

- Padronizar as sete variáveis no conjunto de ajuste e preservar os valores originais para tabelas e gráficos. Oferecer **K = 2, 3 e 4** e registrar a justificativa de `n_clusters`, `init`, `n_init` e `random_state`.
- Exibir as partidas e as médias por grupo. Identificar os grupos com as maiores médias de pontos, assistências, rebotes, cestas de três e faltas. Definir um critério verificável para perfil equilibrado e indicar quando nenhum grupo o atende.
- Mostrar a silhueta de cada K e justificar a configuração recomendada pela separação dos grupos, seus tamanhos e sua interpretação no contexto do basquete.

### 3. Adicionar os quatro métodos restantes

- Implementar Hierarchical Clustering, DBSCAN, GMM e Spectral Clustering sobre o mesmo recorte e as mesmas variáveis. Oferecer configurações de 2 a 4 grupos ou componentes nos métodos que recebem esse parâmetro.
- No DBSCAN, comparar configurações de `eps` e `min_samples`. Exibir o número de grupos encontrado, o ruído e a cobertura da silhueta calculada sobre os pontos agrupados. Explicar os casos em que a silhueta fica indefinida.
- Publicar uma comparação dos cinco métodos por silhueta, tamanho dos grupos, estabilidade e interpretação. Informar o conjunto de observações usado em cada avaliação. [Clustering no scikit-learn](https://scikit-learn.org/stable/modules/clustering.html) · [Silhouette Score](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.silhouette_score.html)

### 4. Estender a análise aos 30 times

- Calcular um perfil por equipe a partir das médias por jogo. Exibir quantidade de partidas e período observado. Padronizar as variáveis entre os 30 perfis e repetir os cinco métodos com parâmetros avaliados para essa população.
- Identificar equipes com perfis semelhantes e examinar a relação entre pontos e assistências e o destaque em rebotes em relação à pontuação. Sustentar as descrições de perfis ofensivos, defensivos, equilibrados ou atípicos com as métricas observadas e seus limites.

### 5. Completar o relatório interativo e a teoria

- Disponibilizar gráficos de dispersão, boxplots por grupo, radares de perfis, histogramas por variável, linhas temporais, barras de contagem e comparações de configurações nos dois recortes. As barras contam observações time-partida no recorte Atlanta/Houston e equipes na liga. Usar títulos, eixos, unidades, legendas e alternativas tabulares.
- Mostrar a sequência temporal das atribuições das partidas de Atlanta e Houston. Na liga, mostrar a evolução das métricas dos integrantes de cada grupo ao longo do período, mantendo a composição definida no recorte completo.
- Ensinar os fundamentos dos cinco algoritmos e relacionar parâmetros, tabelas, gráficos e interpretação à configuração exibida. Para K-Means, cobrir centroide, distância euclidiana, atribuição de observações, atualização dos centroides, custo, convergência e efeito da inicialização. Padronizar unidades e casas decimais nas tabelas.

### 6. Validar e preparar a entrega

- Conferir reprodução dos artefatos, contagem e composição dos grupos, tratamento do ruído e correspondência entre resultados, gráficos, tabelas e conclusões. Exercitar as opções de time, variável, algoritmo e configuração com a API real.
- Validar os links diretos, o funcionamento dos dois relatórios na candidata de publicação e a execução local com `make run`. Atualizar o README com os links e instruções de avaliação e preparar o código-fonte e o link do Projeto 2 para o Classroom. [Fluxo atual de entrega](delivery.md)
