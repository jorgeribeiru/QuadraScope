import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { DataTable } from '@/components/DataTable'
import { QueryBoundary } from '@/components/QueryBoundary'
import { ReportSection } from '@/components/ReportPrimitives'
import {
  api,
  ApiError,
  type ClusteringResult,
  type ProjectTwoAlgorithm,
  type ProjectTwoComparison,
  type ProjectTwoManifest,
  type ProjectTwoScope,
} from '@/lib/api'
import type { Metric } from '@/lib/filters'
import {
  decimal,
  decimal4,
  formatDate,
  metricLabels,
  metricUnits,
  percent,
  teams as focusTeams,
} from '@/lib/format'
import {
  ClusteringProfileCharts,
  ConfigComparisonChart,
  DiagnosticChart,
  type AssignedObservation,
} from './ClusteringCharts'
import { clusterColor, clusterName } from './helpers'

const ALGORITHMS: { id: ProjectTwoAlgorithm; label: string }[] = [
  { id: 'kmeans', label: 'K-Means' },
  { id: 'hierarchical', label: 'Hierarchical (Ward)' },
  { id: 'dbscan', label: 'DBSCAN' },
  { id: 'gmm', label: 'GMM (Mistura Gaussiana)' },
  { id: 'spectral', label: 'Spectral Clustering' },
]

const HIGHLIGHT_METRICS: Metric[] = ['PTS', 'AST', 'REB', 'FG3M', 'PF']

const SECTIONS = [
  ['comparacao-config', 'Configurações e silhueta'],
  ['perfis-clusters', 'Perfis e cards dos clusters'],
  ['perguntas-analise', 'Perguntas orientadoras'],
  ['graficos-clusters', 'Os 7 gráficos'],
  ['observacoes-clusters', 'Observações e atribuições'],
  ['parametros-algoritmo', 'Parâmetros e justificativas'],
]

export function ClusterExplorer({
  scope,
  manifest,
  metaKey,
}: {
  scope: ProjectTwoScope
  manifest: ProjectTwoManifest
  metaKey: readonly string[]
}) {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const isLeague = scope === 'league'

  const rawAlgo = params.get('algoritmo') ?? 'kmeans'
  const algorithm: ProjectTwoAlgorithm = ALGORITHMS.some((item) => item.id === rawAlgo)
    ? (rawAlgo as ProjectTwoAlgorithm)
    : 'kmeans'

  const availableConfigs = manifest.scopes[scope][algorithm]
  const rawConfig = params.get('config') ?? params.get('k')
  const selectedConfig = rawConfig && availableConfigs.includes(rawConfig) ? rawConfig : undefined

  const rawMetric = params.get('variavel') ?? 'PTS'
  const metric: Metric = Object.hasOwn(metricLabels, rawMetric) ? (rawMetric as Metric) : 'PTS'

  const defaultOther: Metric = metric === 'AST' ? 'PTS' : 'AST'
  const rawOther = params.get('variavelY') ?? defaultOther
  const otherMetric: Metric =
    Object.hasOwn(metricLabels, rawOther) && rawOther !== metric
      ? (rawOther as Metric)
      : defaultOther

  const rawTeam = params.get('time') ?? 'all'

  const client = useQueryClient()
  const clusteringQuery = useQuery({
    queryKey: [
      'projeto-2',
      'clustering',
      manifest.release_id,
      scope,
      algorithm,
      selectedConfig ?? 'rec',
    ],
    queryFn: async ({ signal }) => {
      const result = await api.projectTwoClustering(scope, algorithm, selectedConfig, signal)
      if (result.manifest.release_id !== manifest.release_id) {
        void client.invalidateQueries({ queryKey: metaKey })
        throw new ApiError(
          'Os resultados do Projeto 2 foram atualizados. Consulte o novo release.',
          409,
          'dataset_changed',
        )
      }
      return result
    },
  })

  const comparisonQuery = useQuery({
    queryKey: ['projeto-2', 'comparison', manifest.release_id, scope],
    queryFn: ({ signal }) => api.projectTwoComparison(scope, signal),
  })

  function update(updates: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    next.delete('k')
    setParams(next, { preventScrollReset: true })
  }

  return (
    <div className="report-stack">
      <nav className="report-index page-index" aria-label="Seções do relatório de agrupamento">
        <h2>
          {isLeague ? 'Parte 3 · Liga completa (30 times)' : 'Partes 1 e 2 · Atlanta e Houston'}
        </h2>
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

      <QueryBoundary query={clusteringQuery}>
        {(data) => {
          const validTeams = isLeague
            ? data.observations.map((obs) => ({
                id: obs.team_id,
                label: `${obs.team_abbr} · ${obs.team_name}`,
              }))
            : focusTeams.map((item) => ({ id: item.id, label: item.name }))
          const team = validTeams.some((item) => item.id === rawTeam) ? rawTeam : 'all'
          const activeConfig = data.configuration.config_id

          return (
            <div className="report-stack">
              <div
                className="panel kmeans-controls"
                role="region"
                aria-label="Controles de agrupamento"
              >
                <label className="report-control">
                  Algoritmo
                  <select
                    value={algorithm}
                    onChange={(event) => update({ algoritmo: event.target.value, config: null })}
                  >
                    {ALGORITHMS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="report-control">
                  {algorithm === 'dbscan' ? 'Configuração (eps · min)' : 'Número de grupos (K)'}
                  <select
                    value={activeConfig}
                    onChange={(event) => update({ config: event.target.value })}
                  >
                    {data.scores.map((score) => (
                      <option key={score.config_id} value={score.config_id}>
                        {score.label}
                        {score.config_id === data.recommended_config ? ' (recomendado)' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="report-control">
                  {isLeague ? 'Time em destaque' : 'Time exibido'}
                  <select value={team} onChange={(event) => update({ time: event.target.value })}>
                    <option value="all">
                      {isLeague ? 'Todos os 30 times da NBA' : 'Atlanta e Houston (conjunto)'}
                    </option>
                    {validTeams.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="report-control">
                  Variável principal (X)
                  <select
                    value={metric}
                    onChange={(event) => update({ variavel: event.target.value })}
                  >
                    {Object.entries(metricLabels).map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} · {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="report-control">
                  Eixo Y da dispersão
                  <select
                    value={otherMetric}
                    onChange={(event) => update({ variavelY: event.target.value })}
                  >
                    {Object.entries(metricLabels)
                      .filter(([code]) => code !== metric)
                      .map(([code, name]) => (
                        <option key={code} value={code}>
                          {code} · {name}
                        </option>
                      ))}
                  </select>
                </label>

                <p>
                  {isLeague
                    ? 'Os modelos são ajustados sobre os 30 perfis médios padronizados (peso igual por franquia). Selecionar um time destaca sua posição e curva mensal nos mesmos clusters.'
                    : 'Os modelos são ajustados conjuntamente sobre as 149 partidas de Atlanta e Houston nas 7 variáveis padronizadas. Time e variáveis alteram a visualização.'}
                </p>
              </div>

              <ExplorerBody
                data={data}
                comparison={comparisonQuery.data}
                team={team}
                metric={metric}
                otherMetric={otherMetric}
              />
            </div>
          )
        }}
      </QueryBoundary>
    </div>
  )
}

function ExplorerBody({
  data,
  comparison,
  team,
  metric,
  otherMetric,
}: {
  data: ClusteringResult
  comparison: ProjectTwoComparison | undefined
  team: string
  metric: Metric
  otherMetric: Metric
}) {
  const isLeague = data.scope === 'league'
  const { configuration, observations, metrics, scores, balance_limit: limit } = data
  const { clusters, assignments, profiles, assignment_posteriors: posteriors } = configuration
  const viewKey = isLeague ? 'all' : team
  const visibleProfiles = profiles[viewKey] ?? profiles.all

  const assigned: AssignedObservation[] = observations.map((obs, index) => ({
    ...obs,
    group: assignments[index],
    posterior: posteriors ? posteriors[index] : null,
  }))
  const filteredObservations =
    !isLeague && team !== 'all' ? assigned.filter((obs) => obs.team_id === team) : assigned
  const highlightedObservation =
    isLeague && team !== 'all' ? assigned.find((obs) => obs.team_id === team) : undefined

  const validClusters = clusters.filter((cluster) => !cluster.is_noise)
  const noiseCluster = clusters.find((cluster) => cluster.is_noise)
  const nearestBalanced =
    configuration.nearest_balance_cluster_id !== null &&
    configuration.nearest_balance_cluster_id !== undefined
      ? validClusters.find((c) => c.id === configuration.nearest_balance_cluster_id)
      : undefined
  const bounds = data.histogram_edges[metric]
  const activeScore = scores.find((s) => s.config_id === configuration.config_id)!

  return (
    <>
      <ReportSection
        id="comparacao-config"
        title={`Configurações e avaliação · ${data.algorithm_name}`}
      >
        <p>
          {isLeague
            ? `${observations.length} perfis de equipes da NBA calculados pelas médias por jogo das 7 variáveis entre ${formatDate(data.period_from)} e ${formatDate(data.period_to)} (74 a 76 partidas por franquia).`
            : `${observations.length} observações time-partida (75 de Atlanta e 74 de Houston) entre ${formatDate(data.period_from)} e ${formatDate(data.period_to)}. Confrontos diretos geram uma linha para cada equipe.`}
        </p>
        <p>
          <strong>Recomendação neste algoritmo:</strong> {data.recommendation_reason}
        </p>
        {configuration.silhouette == null ? (
          <div className="p2-callout p2-callout-warn" role="status">
            <strong>Silhueta indefinida na configuração {configuration.label}:</strong>{' '}
            {configuration.silhouette_reason}
          </div>
        ) : configuration.silhouette_scope === 'clustered_non_noise' ? (
          <div className="p2-callout" role="status">
            <strong>Atenção à cobertura do DBSCAN:</strong> Silhueta de{' '}
            <strong>{decimal4(configuration.silhouette)}</strong> avaliada somente sobre{' '}
            {configuration.clustered_count} observações agrupadas ({percent(configuration.coverage)}
            ), com {configuration.noise_count} pontos classificados como ruído.
          </div>
        ) : null}

        <div className="p2-dual-charts">
          <ConfigComparisonChart
            algorithm={data.algorithm}
            algorithmName={data.algorithm_name}
            scores={scores}
          />
          <DiagnosticChart data={data} />
        </div>

        <DataTable
          data={scores}
          caption={`Comparação de configurações · ${data.algorithm_name} (silhueta e ARI em 4 casas decimais)`}
          columns={[
            { accessorKey: 'label', header: 'Configuração' },
            { accessorKey: 'n_clusters', header: 'Grupos (n)' },
            {
              accessorKey: 'coverage',
              header: 'Cobertura (%)',
              cell: ({ row }) => percent(row.original.coverage),
            },
            { accessorKey: 'noise_count', header: 'Ruído (n)' },
            {
              accessorKey: 'silhouette',
              header: 'Silhueta',
              cell: ({ row }) =>
                row.original.silhouette == null ? 'Indefinida' : decimal4(row.original.silhouette),
            },
            {
              accessorKey: 'smallest_cluster',
              header: 'Menor grupo (n)',
              cell: ({ row }) => row.original.smallest_cluster ?? '—',
            },
            {
              accessorKey: 'seed_stability',
              header: 'Estab. sementes (ARI)',
              cell: ({ row }) =>
                row.original.seed_stability_kind === 'deterministic'
                  ? '1,0000 (det.)'
                  : decimal4(row.original.seed_stability),
            },
            {
              accessorKey: 'subsample_stability',
              header: 'Estab. subamostra (ARI)',
              cell: ({ row }) =>
                row.original.subsample_stability == null
                  ? '—'
                  : decimal4(row.original.subsample_stability),
            },
            ...(data.algorithm === 'kmeans'
              ? [
                  {
                    accessorKey: 'inertia' as const,
                    header: 'Inércia (WCSS)',
                    cell: ({ row }: { row: { original: (typeof scores)[number] } }) =>
                      row.original.inertia == null ? '—' : decimal(row.original.inertia),
                  },
                ]
              : []),
            ...(data.algorithm === 'gmm'
              ? [
                  {
                    accessorKey: 'bic' as const,
                    header: 'BIC',
                    cell: ({ row }: { row: { original: (typeof scores)[number] } }) =>
                      row.original.bic == null ? '—' : decimal(row.original.bic),
                  },
                  {
                    accessorKey: 'mean_posterior' as const,
                    header: 'Confiança média',
                    cell: ({ row }: { row: { original: (typeof scores)[number] } }) =>
                      row.original.mean_posterior == null
                        ? '—'
                        : percent(row.original.mean_posterior),
                  },
                ]
              : []),
          ]}
        />
      </ReportSection>

      <ReportSection
        id="perfis-clusters"
        title={`Perfis e interpretação · ${data.algorithm_name} (${configuration.label})`}
      >
        {highlightedObservation && (
          <div className="p2-callout" role="status">
            <strong>{highlightedObservation.team_name}</strong> ({highlightedObservation.team_abbr},{' '}
            {highlightedObservation.games_count} jogos) pertence ao{' '}
            <strong>{clusterName(highlightedObservation.group)}</strong> nesta configuração — PTS:{' '}
            {decimal(highlightedObservation.values.PTS)}, REB:{' '}
            {decimal(highlightedObservation.values.REB)}, AST:{' '}
            {decimal(highlightedObservation.values.AST)}, FG3M:{' '}
            {decimal(highlightedObservation.values.FG3M)}.
          </div>
        )}

        <div className="p2-cluster-cards" role="list" aria-label="Resumo semântico dos clusters">
          {clusters.map((cluster) => {
            const membersInLeague = isLeague
              ? assigned
                  .filter((obs) => obs.group === cluster.id)
                  .map((obs) => obs.team_abbr)
                  .join(', ')
              : null
            return (
              <article
                key={cluster.id}
                role="listitem"
                className={`p2-cluster-card ${cluster.is_noise ? 'is-noise' : ''}`}
                style={{ borderLeftColor: clusterColor(cluster.id) }}
              >
                <div className="p2-cluster-card-header">
                  <strong>
                    {cluster.name} — {cluster.semantic_title}
                  </strong>
                  <span className="p2-size-pill">
                    {cluster.size} {isLeague ? 'times' : 'jogos'} ({percent(cluster.share)})
                  </span>
                </div>
                <p>{cluster.semantic_summary}</p>
                {cluster.highlight_tags.length > 0 && (
                  <div className="p2-tags">
                    {cluster.highlight_tags.map((tag) => (
                      <span key={tag} className="p2-tag">
                        {tag}
                      </span>
                    ))}
                    {cluster.mean_posterior !== null && cluster.mean_posterior !== undefined && (
                      <span className="p2-tag">
                        Confiança GMM: {percent(cluster.mean_posterior)}
                      </span>
                    )}
                  </div>
                )}
                {membersInLeague && (
                  <p className="p2-cluster-members">
                    <strong>Equipes:</strong> {membersInLeague}
                  </p>
                )}
              </article>
            )
          })}
        </div>

        <ul className="kmeans-highlights">
          {HIGHLIGHT_METRICS.map((code) => {
            const leaderIds = configuration.leaders[code]
            if (!leaderIds || leaderIds.length === 0) return null
            const maxVal = validClusters.find((c) => c.id === leaderIds[0])!.means[code]
            return (
              <li key={code}>
                <strong>Cluster com maior {metricLabels[code].toLowerCase()}:</strong>{' '}
                {leaderIds.map(clusterName).join(' e ')} com média de {decimal(maxVal)}{' '}
                {metricUnits[code]}.
              </li>
            )
          })}
          <li>
            <strong>Cluster com características equilibradas:</strong>{' '}
            {nearestBalanced ? (
              <>
                {nearestBalanced.name} é o mais próximo da média do recorte (distância RMS de{' '}
                {decimal(nearestBalanced.balance_distance)} DP).{' '}
                {nearestBalanced.is_balanced
                  ? `Atende ao critério verificável de equilíbrio (≤ ${decimal(limit)} DP).`
                  : `Nenhum grupo atende ao critério exploratório de equilíbrio (≤ ${decimal(limit)} DP).`}
              </>
            ) : (
              'Indisponível — nenhum grupo válido formado nesta configuração.'
            )}
          </li>
          {noiseCluster && (
            <li>
              <strong>Observações atípicas (ruído DBSCAN):</strong> {noiseCluster.size}{' '}
              {isLeague ? 'equipes' : 'partidas'} ({percent(noiseCluster.share)}) não atingiram
              densidade local suficiente e permanecem isoladas dos centroides válidos.
            </li>
          )}
        </ul>

        <DataTable
          data={clusters}
          caption={`Perfis dos grupos em unidades originais por jogo (2 casas decimais) · ${configuration.label}`}
          columns={[
            { accessorKey: 'name', header: 'Grupo' },
            { accessorKey: 'size', header: isLeague ? 'Equipes (n)' : 'Total (n)' },
            {
              accessorKey: 'share',
              header: 'Parcela (%)',
              cell: ({ row }) => percent(row.original.share),
            },
            ...(!isLeague
              ? focusTeams.map((item) => ({
                  id: item.short,
                  header: `${item.short} (n)`,
                  accessorFn: (row: (typeof clusters)[number]) =>
                    profiles[item.id]?.find((v) => v.id === row.id)?.size ?? 0,
                }))
              : []),
            ...metrics.map((code) => ({
              id: code,
              header: `${code} (${metricUnits[code].split('/')[0]}/j)`,
              accessorFn: (row: (typeof clusters)[number]) => row.means[code],
              cell: ({ row }: { row: { original: (typeof clusters)[number] } }) =>
                decimal(row.original.means[code]),
            })),
            {
              accessorKey: 'balance_distance',
              header: 'Dist. média (DP)',
              cell: ({ row }) => decimal(row.original.balance_distance),
            },
          ]}
        />

        <details>
          <summary>Ver centroides padronizados do radar (z-score em desvios-padrão)</summary>
          <DataTable
            data={clusters}
            caption="Centroides padronizados dos grupos (z-score · 2 casas decimais)"
            columns={[
              { accessorKey: 'name', header: 'Grupo' },
              ...metrics.map((code) => ({
                id: code,
                header: `${code} (DP)`,
                accessorFn: (row: (typeof clusters)[number]) => row.standardized_means[code],
                cell: ({ row }: { row: { original: (typeof clusters)[number] } }) =>
                  decimal(row.original.standardized_means[code]),
              })),
            ]}
          />
        </details>
      </ReportSection>

      {comparison && (
        <ReportSection
          id="perguntas-analise"
          title={
            isLeague
              ? 'Respostas às perguntas orientadoras · Ênfase nos 30 times'
              : 'Respostas às perguntas orientadoras · Recorte Atlanta e Houston'
          }
        >
          <p>{comparison.summary.points_assists.interpretation}</p>
          <p>
            <strong>Faz sentido no contexto do basquete?</strong>{' '}
            {activeScore.silhouette != null
              ? `Com silhueta de ${decimal4(activeScore.silhouette)}, os grupos não representam divisões rígidas — na NBA, os perfis variam de forma contínua. Ainda assim, os centroides separam regimes táticos reconhecíveis (volume ofensivo em PTS/AST/FG3M, presença física no garrafão em REB/BLK/PF e perfis intermediários). Vale ressaltar que roubos, tocos e faltas capturam apenas parcialmente o desempenho defensivo (não incluem rating defensivo nem percentual cedido ao adversário).`
              : 'Nesta configuração do DBSCAN, a ausência de múltiplos clusters indica que os perfis formam uma nuvem relativamente contínua nesse raio de vizinhança.'}
          </p>

          {!isLeague && (
            <DataTable
              data={comparison.summary.points_assists.team_rows}
              caption="Relação entre pontos, assistências e rebotes nos históricos de Atlanta e Houston"
              columns={[
                { accessorKey: 'team_name', header: 'Equipe' },
                { accessorKey: 'size', header: 'Jogos (n)' },
                {
                  accessorKey: 'points_mean',
                  header: 'PTS (pts/j)',
                  cell: ({ row }) => decimal(row.original.points_mean),
                },
                {
                  accessorKey: 'assists_mean',
                  header: 'AST (ast/j)',
                  cell: ({ row }) => decimal(row.original.assists_mean),
                },
                {
                  accessorKey: 'rebounds_mean',
                  header: 'REB (reb/j)',
                  cell: ({ row }) => decimal(row.original.rebounds_mean),
                },
                {
                  accessorKey: 'points_assists_r',
                  header: 'Correlação PTS×AST (r)',
                  cell: ({ row }) =>
                    row.original.points_assists_r == null
                      ? '—'
                      : decimal4(row.original.points_assists_r),
                },
              ]}
            />
          )}

          <h3>Destaque em rebotes vs pontuação</h3>
          <DataTable
            data={comparison.summary.rebounds_vs_points}
            caption={
              isLeague
                ? 'Equipes da NBA que se destacam em rebotes sem necessariamente liderar em pontuação'
                : 'Comparação direta de rebotes e pontuação entre Atlanta e Houston'
            }
            columns={[
              { accessorKey: 'team_name', header: 'Equipe' },
              { accessorKey: 'rebounds_rank', header: 'Pos. REB' },
              {
                accessorKey: 'rebounds_mean',
                header: 'REB (reb/j)',
                cell: ({ row }) => decimal(row.original.rebounds_mean),
              },
              { accessorKey: 'points_rank', header: 'Pos. PTS' },
              {
                accessorKey: 'points_mean',
                header: 'PTS (pts/j)',
                cell: ({ row }) => decimal(row.original.points_mean),
              },
              { accessorKey: 'note', header: 'Leitura analítica' },
            ]}
          />

          {isLeague && comparison.summary.similar_team_pairs && (
            <>
              <h3>Equipes com perfis estatísticos mais semelhantes na NBA</h3>
              <p>
                Pares de franquias com menor distância euclidiana no espaço padronizado das sete
                variáveis (quanto menor a distância, mais próximos os perfis médios na temporada).
              </p>
              <DataTable
                data={comparison.summary.similar_team_pairs}
                caption="8 pares de franquias mais próximas nas sete variáveis padronizadas"
                columns={[
                  {
                    id: 'a',
                    header: 'Equipe A',
                    accessorFn: (row) => `${row.team_a_abbr} · ${row.team_a_name}`,
                  },
                  {
                    id: 'b',
                    header: 'Equipe B',
                    accessorFn: (row) => `${row.team_b_abbr} · ${row.team_b_name}`,
                  },
                  {
                    accessorKey: 'distance',
                    header: 'Distância euclidiana (z-score)',
                    cell: ({ row }) => decimal4(row.original.distance),
                  },
                ]}
              />
            </>
          )}

          {isLeague && comparison.summary.focus_team_neighbors && (
            <>
              <h3>Onde Atlanta Hawks e Houston Rockets se encaixam na liga</h3>
              <div className="p2-neighbors-grid">
                {focusTeams.map((focusTeam) => {
                  const neighbors = comparison.summary.focus_team_neighbors?.[focusTeam.id] ?? []
                  return (
                    <div key={focusTeam.id} className="panel">
                      <h4>Vizinhos mais próximos de {focusTeam.name}</h4>
                      <ul>
                        {neighbors.map((pair) => (
                          <li key={pair.team_b_id}>
                            <strong>
                              {pair.team_b_name} ({pair.team_b_abbr})
                            </strong>{' '}
                            — distância {decimal4(pair.distance)} DP
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </ReportSection>
      )}

      <ReportSection id="graficos-clusters" title="Gráficos por grupo">
        <ClusteringProfileCharts
          data={data}
          observations={filteredObservations}
          profiles={visibleProfiles}
          metric={metric}
          otherMetric={otherMetric}
          highlightedTeam={team}
        />

        <details>
          <summary>Ver estatística descritiva completa do BoxPlot por cluster ({metric})</summary>
          <DataTable
            data={visibleProfiles}
            caption={`Estatística descritiva de ${metric} por grupo (${metricUnits[metric]} · 2 casas decimais)`}
            columns={[
              {
                id: 'group',
                header: 'Grupo',
                accessorFn: (row) => clusterName(row.id),
              },
              { accessorKey: 'size', header: 'n' },
              {
                id: 'mean',
                header: 'Média',
                accessorFn: (row) => row.distributions[metric]?.mean,
                cell: ({ row }) => {
                  const dist = row.original.distributions[metric]
                  return dist ? decimal(dist.mean) : '—'
                },
              },
              {
                id: 'std',
                header: 'DP',
                accessorFn: (row) => row.distributions[metric]?.std,
                cell: ({ row }) => {
                  const dist = row.original.distributions[metric]
                  return dist && dist.std !== null && dist.std !== undefined
                    ? decimal(dist.std)
                    : '—'
                },
              },
              {
                id: 'cv',
                header: 'CV (%)',
                accessorFn: (row) => row.distributions[metric]?.cv,
                cell: ({ row }) => {
                  const dist = row.original.distributions[metric]
                  return dist && dist.cv !== null && dist.cv !== undefined
                    ? `${decimal(dist.cv)}%`
                    : '—'
                },
              },
              ...['Bigode inf.', 'Q1', 'Mediana', 'Q3', 'Bigode sup.'].map((heading, idx) => ({
                id: heading,
                header: heading,
                accessorFn: (row: (typeof visibleProfiles)[number]) =>
                  row.distributions[metric]?.box[idx],
                cell: ({ row }: { row: { original: (typeof visibleProfiles)[number] } }) => {
                  const dist = row.original.distributions[metric]
                  return dist ? decimal(dist.box[idx]) : '—'
                },
              })),
              {
                id: 'iqr',
                header: 'IQR',
                accessorFn: (row) => row.distributions[metric]?.iqr,
                cell: ({ row }) => {
                  const dist = row.original.distributions[metric]
                  return dist ? decimal(dist.iqr) : '—'
                },
              },
              {
                id: 'outliers',
                header: 'Fora dos bigodes',
                cell: ({ row }) =>
                  row.original.distributions[metric]?.outliers
                    .map((point) => `${point.label} · ${decimal(point.value)}`)
                    .join(', ') || '—',
              },
            ]}
          />
        </details>

        <details>
          <summary>Ver faixas e contagens do histograma ({metric})</summary>
          <DataTable
            data={bounds
              .slice(0, -1)
              .map((start, index) => ({ start, end: bounds[index + 1], index }))}
            caption={`Contagem por faixa de ${metric} (${metricUnits[metric]})`}
            columns={[
              {
                id: 'range',
                header: 'Faixa [início, fim)',
                cell: ({ row }) =>
                  `${row.original.index + 1} · [${decimal(row.original.start)}, ${decimal(row.original.end)}${row.original.index === bounds.length - 2 ? ']' : ')'}`,
              },
              ...visibleProfiles.map((group) => ({
                id: String(group.id),
                header: clusterName(group.id),
                accessorFn: (row: { index: number }) =>
                  group.distributions[metric]?.histogram[row.index] ?? 0,
              })),
            ]}
          />
        </details>
      </ReportSection>

      <ReportSection
        id="observacoes-clusters"
        title={isLeague ? 'Equipes e atribuições' : 'Partidas e atribuições'}
      >
        <DataTable
          data={filteredObservations}
          caption={
            isLeague
              ? `30 equipes da NBA · ${data.algorithm_name} (${configuration.label}) · médias por jogo (2 casas decimais)`
              : `Partidas na seleção · ${data.algorithm_name} (${configuration.label}) · valores por jogo (2 casas decimais)`
          }
          search={{
            label: isLeague ? 'Buscar equipe' : 'Buscar partida',
            text: (row) =>
              isLeague
                ? `${row.team_name} ${row.team_abbr} ${row.team_id}`
                : `${row.game_id ?? ''} ${row.matchup ?? ''} ${row.game_date ?? ''} ${row.game_date ? formatDate(row.game_date) : ''}`,
          }}
          filters={[
            {
              id: 'group',
              label: 'Grupo',
              options: clusters.map((group) => ({
                value: String(group.id),
                label: group.name,
              })),
              value: (row) => String(row.group),
            },
          ]}
          columns={[
            ...(isLeague
              ? [
                  { accessorKey: 'team_abbr' as const, header: 'Sigla' },
                  { accessorKey: 'team_name' as const, header: 'Equipe' },
                  { accessorKey: 'games_count' as const, header: 'Jogos (n)' },
                ]
              : [
                  { accessorKey: 'game_id' as const, header: 'ID' },
                  {
                    accessorKey: 'game_date' as const,
                    header: 'Data',
                    cell: ({ row }: { row: { original: AssignedObservation } }) =>
                      row.original.game_date ? formatDate(row.original.game_date) : '—',
                  },
                  { accessorKey: 'team_abbr' as const, header: 'Time' },
                  { accessorKey: 'matchup' as const, header: 'Confronto' },
                ]),
            {
              id: 'group',
              header: 'Grupo',
              accessorFn: (row) => clusterName(row.group),
            },
            ...(data.algorithm === 'gmm'
              ? [
                  {
                    id: 'posterior',
                    header: 'Prob. posterior',
                    accessorFn: (row: AssignedObservation) => row.posterior,
                    cell: ({ row }: { row: { original: AssignedObservation } }) =>
                      row.original.posterior === null ? '—' : percent(row.original.posterior),
                  },
                ]
              : []),
            ...metrics.map((code) => ({
              id: code,
              header: `${code}`,
              accessorFn: (row: AssignedObservation) => row.values[code],
              cell: ({ row }: { row: { original: AssignedObservation } }) =>
                decimal(row.original.values[code]),
            })),
          ]}
        />
      </ReportSection>

      <ReportSection
        id="parametros-algoritmo"
        title={`Parâmetros e justificativas · ${data.algorithm_name}`}
      >
        <dl className="kmeans-theory">
          {data.parameter_justifications.map((item) => (
            <div key={item.name}>
              <dt>
                {item.name}: <code>{item.value}</code>
              </dt>
              <dd>{item.reason}</dd>
            </div>
          ))}
        </dl>
        <p>
          Quer consultar a formulação matemática completa deste algoritmo?{' '}
          <Link to={`/projeto-2/teoria#${data.algorithm}`}>
            Abrir teoria de {data.algorithm_name}
          </Link>{' '}
          ou{' '}
          <Link to={`/projeto-2/comparacao?recorte=${data.scope}`}>
            comparar todos os 5 algoritmos neste recorte
          </Link>
          .
        </p>
      </ReportSection>
    </>
  )
}
