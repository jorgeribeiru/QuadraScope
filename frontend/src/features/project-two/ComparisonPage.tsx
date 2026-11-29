import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { DataTable } from '@/components/DataTable'
import { QueryBoundary } from '@/components/QueryBoundary'
import { ReportSection } from '@/components/ReportPrimitives'
import { api, type ProjectTwoManifest, type ProjectTwoScope } from '@/lib/api'
import { decimal, decimal4, formatDate, percent } from '@/lib/format'
import { AgreementHeatmapChart, CompositionChart, MethodSilhouetteChart } from './ClusteringCharts'

const SECTIONS = [
  ['decisao-metodos', 'Recomendação para tomada de decisão'],
  ['tabela-comparativa', 'Tabela comparativa dos 5 algoritmos'],
  ['graficos-comparacao', 'Visualizações comparativas e ARI'],
  ['guia-escolha', 'Quando usar cada algoritmo'],
]

export function ComparisonPage({ manifest }: { manifest: ProjectTwoManifest }) {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const rawScope = params.get('recorte')
  const scope: ProjectTwoScope = rawScope === 'league' ? 'league' : 'focus'

  const query = useQuery({
    queryKey: ['projeto-2', 'comparison', manifest.release_id, scope],
    queryFn: ({ signal }) => api.projectTwoComparison(scope, signal),
  })

  function changeScope(nextScope: ProjectTwoScope) {
    const next = new URLSearchParams(params)
    next.set('recorte', nextScope)
    setParams(next, { preventScrollReset: true })
  }

  return (
    <div className="report-stack">
      <nav className="report-index page-index" aria-label="Seções da comparação de algoritmos">
        <h2>Comparação dos 5 métodos</h2>
        <ul>
          {SECTIONS.map(([id, title]) => (
            <li key={id}>
              <Link to={{ pathname: location.pathname, search: location.search, hash: `#${id}` }}>
                <strong>{title}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="panel kmeans-controls" role="region" aria-label="Recorte da comparação">
        <label className="report-control">
          Recorte comparado
          <select
            value={scope}
            onChange={(event) => changeScope(event.target.value as ProjectTwoScope)}
          >
            <option value="focus">Partes 1 e 2 · Atlanta e Houston (149 partidas)</option>
            <option value="league">Parte 3 · Liga completa (30 times da NBA)</option>
          </select>
        </label>
        <p>
          Cada algoritmo aparece com sua configuração recomendada no recorte selecionado, permitindo
          comparar separação (silhueta), cobertura, ruído, estabilidade e concordância (ARI).
        </p>
      </div>

      <QueryBoundary query={query}>
        {({ summary }) => {
          const isLeague = summary.scope === 'league'
          const explorerBase = isLeague ? '/projeto-2/liga' : '/projeto-2'
          return (
            <div className="report-stack">
              <ReportSection id="decisao-metodos" title="Síntese para tomada de decisão">
                <p>
                  Recorte analisado: <strong>{summary.observation_count}</strong>{' '}
                  {isLeague ? 'perfis médios de equipes' : 'observações time-partida'} (
                  {summary.team_count} equipes) entre {formatDate(summary.period_from)} e{' '}
                  {formatDate(summary.period_to)}.
                </p>
                <div className="p2-callout">
                  <strong>Decisão recomendada:</strong> {summary.decision_summary}
                </div>
                <p>
                  <Link to={`${explorerBase}?algoritmo=${summary.recommended_algorithm}`}>
                    Explorar os gráficos e clusters do método recomendado neste recorte
                  </Link>
                </p>
              </ReportSection>

              <ReportSection id="tabela-comparativa" title="Quadro comparativo dos 5 algoritmos">
                <DataTable
                  data={summary.algorithms}
                  caption={`Comparação padronizada dos 5 algoritmos · ${isLeague ? 'Liga (30 times)' : 'Atlanta e Houston (149 partidas)'}`}
                  columns={[
                    {
                      accessorKey: 'algorithm_name',
                      header: 'Algoritmo',
                      cell: ({ row }) => (
                        <Link
                          to={`${explorerBase}?algoritmo=${row.original.algorithm}&config=${row.original.recommended_config}`}
                        >
                          <strong>{row.original.algorithm_name}</strong>
                        </Link>
                      ),
                    },
                    { accessorKey: 'config_label', header: 'Config. rec.' },
                    { accessorKey: 'n_clusters', header: 'Grupos' },
                    {
                      accessorKey: 'coverage',
                      header: 'Cobertura',
                      cell: ({ row }) => percent(row.original.coverage),
                    },
                    { accessorKey: 'noise_count', header: 'Ruído (n)' },
                    {
                      accessorKey: 'silhouette',
                      header: 'Silhueta',
                      cell: ({ row }) =>
                        row.original.silhouette == null
                          ? 'Indefinida'
                          : decimal4(row.original.silhouette),
                    },
                    {
                      id: 'population',
                      header: 'Base da silhueta',
                      accessorFn: (row) =>
                        row.silhouette_scope === 'all_observations'
                          ? '100% dos pontos'
                          : row.silhouette_scope === 'clustered_non_noise'
                            ? 'Somente agrupados'
                            : 'Indefinida',
                    },
                    {
                      accessorKey: 'smallest_cluster',
                      header: 'Menor grupo',
                      cell: ({ row }) => row.original.smallest_cluster ?? '—',
                    },
                    {
                      accessorKey: 'seed_stability',
                      header: 'Estab. sementes',
                      cell: ({ row }) =>
                        row.original.seed_stability_kind === 'deterministic'
                          ? '1,0000 (det.)'
                          : decimal4(row.original.seed_stability),
                    },
                    {
                      accessorKey: 'subsample_stability',
                      header: 'Estab. subamostra',
                      cell: ({ row }) =>
                        row.original.subsample_stability == null
                          ? '—'
                          : decimal4(row.original.subsample_stability),
                    },
                    {
                      id: 'native',
                      header: 'Métrica nativa',
                      cell: ({ row }) =>
                        row.original.native_metric_value == null
                          ? '—'
                          : `${row.original.native_metric_label}: ${decimal(row.original.native_metric_value)}`,
                    },
                  ]}
                />

                <ul className="kmeans-highlights">
                  {summary.algorithms.map((row) => (
                    <li key={row.algorithm}>
                      <strong>
                        {row.algorithm_name} ({row.config_label}):
                      </strong>{' '}
                      {row.summary_note}
                    </li>
                  ))}
                </ul>
              </ReportSection>

              <ReportSection
                id="graficos-comparacao"
                title="Visualizações comparativas e concordância entre métodos"
              >
                <div className="kmeans-charts">
                  <MethodSilhouetteChart rows={summary.algorithms} />
                  <AgreementHeatmapChart summary={summary} />
                </div>
                <CompositionChart summary={summary} />

                <details>
                  <summary>Ver tabela completa da matriz de concordância (ARI 5×5)</summary>
                  <DataTable
                    data={summary.agreement_matrix}
                    caption="Concordância par-a-par (ARI · 4 casas decimais) e amostra avaliada"
                    columns={[
                      {
                        accessorKey: 'algorithm_a',
                        header: 'Algoritmo A',
                        cell: ({ row }) => row.original.algorithm_a.toUpperCase(),
                      },
                      {
                        accessorKey: 'algorithm_b',
                        header: 'Algoritmo B',
                        cell: ({ row }) => row.original.algorithm_b.toUpperCase(),
                      },
                      {
                        accessorKey: 'ari',
                        header: 'ARI',
                        cell: ({ row }) =>
                          row.original.ari == null ? '—' : decimal4(row.original.ari),
                      },
                      { accessorKey: 'evaluated_n', header: 'n avaliado' },
                      {
                        accessorKey: 'coverage_ratio',
                        header: 'Cobertura da interseção',
                        cell: ({ row }) => percent(row.original.coverage_ratio),
                      },
                    ]}
                  />
                </details>
              </ReportSection>

              <ReportSection id="guia-escolha" title="Guia prático para tomada de decisão">
                <dl className="kmeans-theory">
                  <div>
                    <dt>K-Means — referência operacional simples</dt>
                    <dd>
                      Melhor escolha quando a comissão técnica precisa de poucos regimes claros,
                      cobertura de 100% dos dados e centroides diretamente interpretáveis em médias
                      por jogo.
                    </dd>
                  </div>
                  <div>
                    <dt>Hierarchical (Ward) — leitura de proximidade e hierarquia</dt>
                    <dd>
                      Ideal para comparar franquias da liga (n = 30): totalmente determinístico,
                      mostra quais equipes se fundem primeiro e oferece cortes limpos em K = 2, 3 e
                      4.
                    </dd>
                  </div>
                  <div>
                    <dt>DBSCAN — detecção de partidas ou times atípicos</dt>
                    <dd>
                      Útil como diagnóstico complementar para isolar observações fora da densidade
                      típica (ruído = -1). Não substitui uma segmentação completa quando todas as
                      equipes ou partidas precisam ser classificadas.
                    </dd>
                  </div>
                  <div>
                    <dt>GMM — fronteiras probabilísticas suaves</dt>
                    <dd>
                      Indicado quando interessa saber o grau de incerteza de atribuição de cada jogo
                      ou equipe (probabilidade posterior), evidenciando casos na zona de transição
                      entre perfis.
                    </dd>
                  </div>
                  <div>
                    <dt>Spectral Clustering — estrutura local em grafo</dt>
                    <dd>
                      Complementa K-Means e Ward ao particionar um grafo de vizinhos mais próximos,
                      verificando se as fronteiras dependem da geometria esférica euclidiana.
                    </dd>
                  </div>
                </dl>
              </ReportSection>
            </div>
          )
        }}
      </QueryBoundary>
    </div>
  )
}
