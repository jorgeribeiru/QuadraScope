# Projeto 2 · Parte 1 · K-Means

Abra `/projeto-2` pelo link **Projeto 2**. Para executar localmente, use `make install` na primeira instalação e `make run` na raiz. As seleções são compartilháveis por URL, por exemplo `/projeto-2?k=3&time=1610612745&variavel=REB`.

## Método e população

O agrupamento usa 149 observações time-partida da base enriquecida validada, com 75 de Atlanta e 74 de Houston. São mantidos os totais por jogo, incluindo prorrogações. Cada confronto direto tem uma observação por equipe. Os ajustes usam PTS, REB, AST, STL, BLK, PF e FG3M com média e desvio-padrão populacional calculados no recorte conjunto. Selecionar time ou variável altera a exibição. A numeração dos grupos segue a média decrescente de PTS em cada K.

Usamos K de 2 a 4, distância euclidiana, inicialização `k-means++`, 30 inicializações para reduzir a dependência de um ponto de partida e semente 42. Reportamos inércia, silhueta média e estabilidade como a média do índice de Rand ajustado entre pares de ajustes com sementes 42, 7, 19, 73 e 101. Esse diagnóstico avalia sensibilidade à inicialização neste recorte. O perfil mais próximo da média conjunta é identificado pela raiz da média dos quadrados das sete coordenadas padronizadas. O limite exploratório para a indicação de equilíbrio é 0,50.

No recorte atual, K = 2 tem a maior silhueta (0,1932), estabilidade 1,00 no conjunto de sementes avaliado e grupos de 63 e 86 observações. Para K = 3 e K = 4, as silhuetas são 0,1445 e 0,1420. A separação ainda é limitada. A interpretação e as tabelas do relatório detalham as configurações, o destaque em cada variável e a composição dos grupos.

Os histogramas usam oito faixas de mesma largura definidas sobre os valores conjuntos de cada variável. Os boxplots usam quartis lineares e bigodes baseados em 1,5 × IQR. O radar usa os centroides padronizados do ajuste conjunto. Os gráficos temporais conectam as observações em ordem cronológica por equipe.

## Build e interface HTTP

- `make data-build` gera os dois releases. O agrupamento usa o snapshot validado da ingestão existente e publica o próprio manifesto, artefato e ponteiro em `data/processed/projeto-2/`.
- `make data-validate` valida os dois releases. `make data-reproduce` compara builds independentes de cada análise.
- `GET /api/projeto-2/v1/kmeans/meta` identifica o release. `GET /api/projeto-2/v1/kmeans?k=2` devolve as métricas de comparação, a configuração pedida, as atribuições e os dados gráficos. As duas rotas oferecem ETag. Se o release de agrupamento estiver indisponível, elas respondem 503.
- `make api-contracts` exporta o OpenAPI e regenera os tipos TypeScript. `make deploy-prepare` inclui os resultados já calculados no pacote da aplicação.
