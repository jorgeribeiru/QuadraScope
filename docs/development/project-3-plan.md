# Plano de implementação do Projeto 3

O Projeto 3 acrescenta ao QuadraScope um relatório de **seleção de variáveis para o próximo jogo**. A entrega mostra quais estatísticas históricas merecem ser consideradas para um alvo e uma equipe, como cada técnica chega à sua ordem e quais problemas afetam a seleção. O plano usa a contextualização, as figuras e os requisitos das páginas 2 a 5 do enunciado.

## Executar e conferir a implementação

Após `make install`, executar `make run` e abrir `http://127.0.0.1:5173/projeto-3`. A entrada **Projeto 3** na navegação leva ao mesmo relatório. Para reproduzir uma seleção específica, usar, por exemplo, `/projeto-3?time=1610612745&alvo=AST&tecnica=lasso&top=5`. As páginas de comparação, diagnósticos e metodologia preservam a seleção da URL.

O build calcula os resultados em Python e publica um manifesto e um JSON por equipe e alvo. A consulta HTTP correspondente ao exemplo é `GET /api/projeto-3/v1/selection?team_id=1610612745&target=AST`. A tabela de diagnóstico identifica os pares de preditores com correlação absoluta de pelo menos 0,85 no treino. O relatório informa as datas dos três blocos de validação, o período de teste e a frequência de cada variável nos primeiros lugares. Empates na posição de corte podem ampliar o Top solicitado.

| Verificação | Comando |
| --- | --- |
| Conferir integridade e contratos dos resultados publicados | `make data-validate` |
| Reconstruir os históricos pelo CSV e conferir os rankings de Pearson dos 210 pares | `make report-audit` |
| Refazer os ajustes e comparar a identidade do release | `make data-reproduce` |
| Validar backend, interface e navegação | `make check`, `make web-check` e `make web-e2e` |

Para demonstrar o relatório, selecionar Atlanta e pontos, consultar Pearson e abrir a metodologia. A média recente de desperdícios de posse (`TOV`) lidera com `r ≈ 0,246` nos 56 jogos de desenvolvimento. Nos 14 jogos de teste, a média recente de pontos teve erro absoluto médio de 12,16 pontos, contra 13,13 da floresta. Com Houston e o mesmo alvo, a associação líder tem `r ≈ 0,425` e a floresta obtém erro de 9,55 pontos, frente a 10,20 da média recente. Esses valores descrevem o recorte avaliado.

## Escopo e dados

- Disponibilizar os 30 times da base e sete alvos numéricos (`PTS`, `REB`, `AST`, `STL`, `BLK`, `PF` e `FG3M`). `PTS` e `AST` são os exemplos do enunciado. Os demais seguem o catálogo adotado no QuadraScope. A tela abre com Atlanta e `PTS` para facilitar a avaliação.
- Calcular resultados por par **equipe × alvo**, sobre os jogos da própria equipe. A base validada oferece 2.238 registros time-partida de 1.119 partidas, com 74 a 76 jogos por equipe. Atlanta tem 75 e Houston, 74. O relatório informa o período e quantos jogos entraram em cada análise.
- Para estimar o alvo no jogo `t`, usar inicialmente a média dos cinco jogos anteriores da equipe para cada estatística candidata. Ordenar por data e identificador, aplicar a defasagem antes da média móvel e reservar os primeiros cinco jogos para formar o histórico. Registrar a janela e auditar as datas associadas a cada observação. A avaliação representa previsões de um jogo à frente, com o histórico atualizado conforme cada partida termina.
- Partir do catálogo de estatísticas de arremesso, rebotes, assistências, roubos, tocos, desperdícios de posse, faltas e pontos. As sete variáveis do catálogo de alvos oferecem somente seis outras medidas por alvo. O Top 10 exige usar também candidatas auxiliares documentadas na base. O inventário começa com `FGM`, `FGA`, `FG_PCT`, `FG3M`, `FG3A`, `FG3_PCT`, `FTM`, `FTA`, `FT_PCT`, `OREB`, `DREB`, `REB`, `AST`, `STL`, `BLK`, `TOV`, `PF` e `PTS`.
- Retirar o próprio alvo do conjunto de candidatas da entrega. Usar IDs e datas para chave e ordenação. Excluir do catálogo de preditores `WL`, acumulados pós-jogo, placar adversário, saldo e prorrogações. A figura cita `PLUS_MINUS`, campo ausente no CSV. Registrar essa indisponibilidade. Frações e contagens históricas permanecem identificáveis pelo nome original e pela janela.
- Dividir cada série em desenvolvimento e teste cronológico final, reservando aproximadamente 20% dos jogos utilizáveis para o teste. No desenvolvimento, usar três blocos de validação após treinos em janela expansiva. Medir os blocos em quantidade de jogos e mostrar suas datas. Ajustar seleção, imputação quando aplicável, escalas e hiperparâmetros com os respectivos jogos de treino. O teste final fica reservado para avaliação dos modelos de apoio já definidos. [Validação temporal no scikit-learn](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)

[Dicionário do QuadraScope](../data/data-dictionary.md) · [CSV original](../../data/raw/stats_times_regular_final.csv)

## Técnicas e critérios dos rankings

Implementar cada técnica em módulo Python independente, com entrada e contrato de saída comuns. A saída inclui pontuação, posição calculada antes do arredondamento, sinal quando aplicável, tamanho da amostra, parâmetros, estado e motivo de indisponibilidade. Scores empatados recebem a mesma posição e são exibidos em ordem de sigla.

| Técnica | Regra de ordenação | Critérios a mostrar na interface |
| --- | --- | --- |
| Pearson | Maior magnitude de `r` primeiro. | `r` com sinal, amostra, força segundo faixas publicadas e p-valor bivariado exploratório à parte. Distinguir associação linear fraca de evidência estatística insuficiente. |
| Spearman | Maior magnitude de `ρ` primeiro. | Correlação dos postos, tratamento de empates, sinal, amostra e capacidade de detectar associações monotônicas. |
| p-valor | Menor p-valor ajustado primeiro no teste de `βⱼ = 0` em regressão linear múltipla. | Coeficiente e p-valor bruto e ajustado, nível de 5%, covariáveis incluídas e tamanho da amostra. Usar correção de Holm por equipe e alvo e erros-padrão HAC por ordem de jogo para considerar autocorrelação. Identificar resultados como exploratórios, considerando amostra pequena, seleção preliminar e intervalos irregulares entre partidas. Marcar modelos sem posto completo ou graus de liberdade suficientes. |
| VIF | Menor `1/(1 − R²ⱼ)` primeiro, com `R²ⱼ` do ajuste da candidata pelas demais. | Diagnóstico de independência entre preditores, sinalização a partir de VIF 5 e estado de colinearidade perfeita. Exibir antes e depois do tratamento. VIF responde ao problema de redundância no conjunto de preditores. |
| Informação mútua | Maior estimativa primeiro. | Estimador para regressão, número de vizinhos, unidade da estimativa, semente e ausência de sinal direcional. Interpretar estimativas baixas à luz da amostra. |
| Random Forest | Maior redução média de impureza primeiro. | Importância normalizada, configuração e desempenho temporal. Exibir a importância por permutação em blocos de validação como coluna complementar disponível na comparação, com aumento médio do MAE e variabilidade entre repetições. |
| LASSO | Maior `abs(βⱼ)` em preditores padronizados primeiro. | Coeficiente com sinal, penalidade L1, `alpha` escolhido em validação temporal e indicação explícita de coeficiente zero. A lista de selecionadas contém os coeficientes diferentes de zero. |

[Covariância HAC no statsmodels](https://www.statsmodels.org/stable/generated/statsmodels.stats.sandwich_covariance.cov_hac.html) · [Importância por permutação no scikit-learn](https://scikit-learn.org/stable/modules/permutation_importance.html)

### Diagnósticos e tratamento

| Verificação | Tratamento proposto |
| --- | --- |
| Data leakage | Provar em testes que toda candidata usa jogos anteriores. Conferir que alterar valores do jogo-alvo ou de jogos futuros deixa suas features e o treino anterior intactos. Registrar os campos vetados e o motivo. |
| Multicolinearidade e redundância | Auditar identidades como totais de rebotes e componentes, dependências entre cestas e pontos e relações entre conversões, tentativas e percentuais. Definir uma preferência documentada de representante por família quando houver dependência exata. Revisar pares fortemente correlacionados e VIF alto, registrar inclusões, exclusões e alertas com evidência e recalcular o VIF. |
| Dados ausentes e baixa variabilidade | Contabilizar ausências e distinguir aquecimento da janela. Excluir jogos com alvo ausente e preditores constantes no treino. Para ausências incidentais em preditores elegíveis, usar mediana do treino e reportar a quantidade imputada. Marcar candidatas quase constantes e publicar a regra de detecção. |
| Outliers, escala e assimetria | Identificar valores extremos e assimetria no treino. Preservar jogos válidos e usar sensibilidade das posições a escolhas de escala ou tratamento robusto quando o diagnóstico indicar influência. Padronizar os preditores do LASSO dentro de cada divisão. |
| Irrelevância e instabilidade | Sinalizar associação fraca, ausência de contribuição estatística, coeficientes zerados e posições instáveis, com o critério próprio de cada método. Medir frequência no Top 3/5/10 entre blocos cronológicos e mostrar o número de blocos que sustentou a estimativa. |
| Overfitting e viés de seleção | Mostrar MAE fora do treino para Random Forest e LASSO e comparar com a média histórica do alvo nos cinco jogos anteriores. Publicar período, amostra e limites de generalização do recorte. Congelar regras e parâmetros antes do teste final. |

Os conjuntos ordenados podem ter menos de dez candidatas, por exemplo quando o LASSO seleciona poucas variáveis. Nesse caso, o Top 10 mostra as candidatas disponíveis e a razão da diferença. A interface distingue exclusão, ausência de estimativa e posição calculada. Resultados são associações, diagnósticos ou evidências dependentes do modelo. O relatório técnico explica que PCA gera componentes, enquanto as técnicas deste projeto avaliam ou selecionam as variáveis originais.

## Apresentação e experiência de avaliação

| Área | Conteúdo |
| --- | --- |
| `/projeto-3` | Entrada **Projeto 3** na barra lateral, com seletores de time, alvo, técnica e Top 3/5/10. Explicar o horizonte, as partidas usadas e mostrar ranking individual e tabela de critérios junto ao resultado. |
| `/projeto-3/comparacao` | Seleção simultânea de técnicas e matriz com uma linha por candidata e uma coluna de posições por técnica, seguindo o exemplo do enunciado. Exibir também quantas vezes cada variável aparece entre as primeiras posições e seu ranking de consenso. |
| `/projeto-3/diagnosticos` | Inventário de candidatas e tabela de variáveis redundantes, inadequadas ou problemáticas, com evidência, decisão e consequência no conjunto final. Mostrar indisponibilidades, VIF antes/depois e estabilidade. |
| `/projeto-3/metodologia` | Relatório técnico navegável com fórmulas, regras de ordenação, pré-processamento, escolhas matemáticas, resultados de validação, limites e exemplos reais de interpretação. |

Na comparação, calcular o consenso pela média de posições relativas dos métodos de relevância escolhidos, com peso igual. Para um método com `m > 1` candidatas que receberam posição, usar `(posição − 1)/(m − 1)` e ordenar pela menor média. Empates no consenso compartilham a posição em qualquer ordem de seleção das técnicas. Coeficientes zerados ou outras candidatas conhecidamente fora da seleção recebem o último escore no consenso. Dados indisponíveis recebem estado próprio e a candidata só entra no consenso se houver evidência em todos os métodos de relevância escolhidos. Mostrar a matriz de posições completa do recorte e a justificativa do consenso. O VIF pode participar da matriz como diagnóstico de redundância. Com técnicas de relevância selecionadas, a contagem de presenças no Top considera essas técnicas. Quando o usuário escolhe apenas um método de relevância, a tabela mostra sua ordem individual. Quando escolhe apenas VIF, mostra a ordem diagnóstica.

Preservar time, alvo, quantidade e métodos na URL. Usar os componentes existentes de tabelas, estados, navegação por teclado e formatação. Usar gráficos de apoio para posições, estabilidade ou importância quando complementarem a tabela exigida.

## Integração ao QuadraScope

- **Python** · Usar o `games.json` validado como fonte, o registro de métricas, NumPy, SciPy e scikit-learn. Organizar montagem de features, diagnósticos e sete seletores em `backend/analytics/feature_selection/`. Usar statsmodels como dependência offline para a regressão múltipla e sua inferência.
- **Artefatos** · Criar contratos Pydantic, repositório e script de build/validação/reprodução próprios. Pré-calcular por equipe e alvo e gravar resultados, posições completas, diagnósticos e manifesto com hash da fonte, metodologia, dependências, partições e sementes em `data/processed/projeto-3/`. Validar hashes e consistência antes da promoção atômica. Medir o tamanho do pacote e servir as consultas a partir desses resultados.
- **FastAPI** · Publicar `GET /api/projeto-3/v1/meta` e `GET /api/projeto-3/v1/selection?team_id=...&target=...`. Entregar os rankings completos, diagnósticos e metadados do par selecionado. Top N e comparação são operações sobre as posições retornadas. Usar ETag, estados explícitos e isolamento de indisponibilidade por projeto. Cada resultado retorna o identificador do release para conferência com os metadados antes de armazenar a resposta no cache. Regenerar OpenAPI e os tipos TypeScript com `make api-contracts`.
- **React** · Carregar as rotas do Projeto 3 sob demanda e preservar URLs e filtros dos dois projetos anteriores, com `/` como entrada para o Projeto 1. Usar TanStack Query com chaves por projeto, release, time e alvo. Garantir recarga de URLs diretas e a seleção independente dos relatórios.
- **Entrega** · Integrar os artefatos a `make run`, build, validação, reprodução, auditoria, CI e empacotamento. Configurar os rewrites da SPA e checar o Projeto 3 na candidata de publicação junto aos Projetos 1 e 2. O runtime da API serve dados pré-calculados.

## Etapas e critérios de aceite

| Etapa | Entrega verificável |
| --- | --- |
| 1. Abrir a área Projeto 3 | Entrada na navegação, URLs próprias e testes de acesso direto, recarga, foco e navegação entre os três projetos. |
| 2. Construir a base temporal | Piloto Atlanta/Houston para `PTS` e `AST`. Auditoria de junção, datas e contagens, cobertura do catálogo, testes de vazamento e inventário de candidatas. |
| 3. Implementar e validar os sete módulos | Casos de referência com associação positiva e negativa, dependência monotônica, colinearidade perfeita, constante, ausência de dados e coeficiente LASSO zerado. Diagnósticos e estabilidade reproduzíveis. |
| 4. Gerar artefatos e integrar a API | Cobrir o catálogo equipe × alvo. Conferir estados de amostra insuficiente, identidade do release, respostas válidas e inválidas e disponibilidade independente dos demais projetos. |
| 5. Concluir relatório e apresentação | Exercitar mudança de time, alvo e método, Top 3/5/10, comparação simultânea, tabela de critérios, diagnósticos e metodologia. Conferir que os números e as narrativas exibidas reproduzem os artefatos. |
| 6. Validar a entrega | Executar pytest, Vitest e Playwright, reproduzir o build e validar a candidata. Documentar a execução e os links. Demonstrar os sete métodos com `PTS` e `AST`, trocar de equipe para o mesmo alvo e concluir com um exemplo de variável excluída ou instável encontrado nos resultados reais. |

O marco de aceite científico é conseguir rastrear qualquer posição da tela até a equipe, o alvo, os jogos de treino e a regra de ordenação, com registro das candidatas excluídas e dos limites observados.
