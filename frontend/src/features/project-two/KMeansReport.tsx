import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { DataTable } from '@/components/DataTable'
import { QueryBoundary } from '@/components/QueryBoundary'
import { ReportSection } from '@/components/ReportPrimitives'
import { api, ApiError, type KMeansResult } from '@/lib/api'
import type { Metric } from '@/lib/filters'
import { decimal, formatDate, metricLabels, teams } from '@/lib/format'
import { KComparisonChart, KProfileCharts, type AssignedGame } from './KMeansCharts'

const sections = [
  ['comparacao-k', 'Comparação de K'],
  ['perfis-kmeans', 'Perfis e interpretação'],
  ['graficos-kmeans', 'Gráficos'],
  ['partidas-kmeans', 'Partidas'],
  ['teoria-kmeans', 'Teoria e parâmetros'],
]
const label = (id: number) => `Grupo ${id}`
const teamName = (id: string) => teams.find((team) => team.id === id)?.short ?? id
const highlightMetrics: Metric[] = ['PTS', 'AST', 'REB', 'FG3M', 'PF']
const metaKey = ['projeto-2', 'kmeans-meta'] as const

export function KMeansReport() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const kParam = params.get('k')
  const k = kParam === '3' || kParam === '4' ? Number(kParam) : 2
  const teamParam = params.get('time')
  const metricParam = params.get('variavel') ?? 'PTS'
  const team = teams.find((item) => item.id === teamParam)?.id ?? 'all'
  const metric: Metric = Object.hasOwn(metricLabels, metricParam) ? (metricParam as Metric) : 'PTS'
  const meta = useQuery({
    queryKey: metaKey,
    queryFn: ({ signal }) => api.kmeansMeta(signal),
    staleTime: 0,
    refetchInterval: 60_000,
  })

  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { preventScrollReset: true })
  }

  return (
    <>
      <nav className="report-index page-index" aria-label="Seções do Projeto 2">
        <h2>Parte 1 · K-Means</h2>
        <ul>
          {sections.map(([id, title]) => (
            <li key={id}>
              <Link to={{ pathname: location.pathname, search: location.search, hash: `#${id}` }}>
                <strong>{title}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="panel kmeans-controls" role="region" aria-label="Seleção do K-Means">
        <label className="report-control">
          Número de grupos (K)
          <select value={k} onChange={(event) => update('k', event.target.value)}>
            {[2, 3, 4].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="report-control">
          Time exibido
          <select value={team} onChange={(event) => update('time', event.target.value)}>
            <option value="all">Atlanta e Houston</option>
            {teams.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="report-control">
          Variável exibida
          <select value={metric} onChange={(event) => update('variavel', event.target.value)}>
            {Object.entries(metricLabels).map(([code, name]) => (
              <option key={code} value={code}>
                {code} · {name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Os modelos usam as sete variáveis e o histórico conjunto. Time e variável alteram a
          exibição.
        </p>
      </div>
      <QueryBoundary query={meta}>
        {(manifest) => (
          <KMeansSelection release={manifest.release_id} k={k} team={team} metric={metric} />
        )}
      </QueryBoundary>
    </>
  )
}

function KMeansSelection({
  release,
  k,
  team,
  metric,
}: {
  release: string
  k: number
  team: string
  metric: Metric
}) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['projeto-2', 'kmeans', release, k],
    queryFn: async ({ signal }) => {
      const result = await api.kmeans(k, signal)
      if (result.manifest.release_id !== release) {
        void client.invalidateQueries({ queryKey: metaKey })
        throw new ApiError(
          'Os resultados foram atualizados. Consulte o novo release.',
          409,
          'dataset_changed',
        )
      }
      return result
    },
  })
  return (
    <QueryBoundary query={query}>
      {(data) => <KMeansResults key={`${release}:${k}`} data={data} team={team} metric={metric} />}
    </QueryBoundary>
  )
}

function KMeansResults({
  data,
  team,
  metric,
}: {
  data: KMeansResult
  team: string
  metric: Metric
}) {
  const { configuration, games, metrics, scores, recommended_k: best, balance_limit: limit } = data
  const { clusters, assignments, profiles } = configuration
  const visible = profiles[team]
  const assigned = games.map((game, index): AssignedGame => ({
    ...game,
    group: assignments[index],
  }))
  const selected = team === 'all' ? assigned : assigned.filter((game) => game.team_id === team)
  const nearest = clusters.reduce((a, b) => (a.balance_distance <= b.balance_distance ? a : b))
  const bestScore = scores.find((score) => score.k === best)!
  const bestStability = Math.max(...scores.map((score) => score.stability))
  const bounds = data.histogram_edges[metric]
  const pointsLeader = clusters[0]
  const reboundingLeader = clusters.reduce((a, b) => (a.means.REB >= b.means.REB ? a : b))
  return (
    <>
      <ReportSection id="comparacao-k" title="Comparação de K">
        <p>
          {games.length} observações time-partida entre {formatDate(games[0].game_date)} e{' '}
          {formatDate(games[games.length - 1].game_date)}. Os confrontos diretos contribuem com uma
          linha para cada equipe.
        </p>
        <p>
          Recomendação no recorte observado: <strong>K = {best}</strong>. Essa configuração tem a
          maior silhueta ({decimal(bestScore.silhouette)}), com pelo menos{' '}
          {bestScore.smallest_cluster} observações por grupo e estabilidade média de{' '}
          {decimal(bestScore.stability)}
          {bestScore.stability === bestStability
            ? ', a mais alta entre as configurações avaliadas'
            : ''}
          . A silhueta perto de zero indica sobreposição. A divisão descreve tendências do recorte.
        </p>
        <KComparisonChart scores={scores} />
        <DataTable
          data={scores}
          caption="Comparação de configurações K-Means"
          columns={[
            { accessorKey: 'k', header: 'K' },
            {
              accessorKey: 'silhouette',
              header: 'Silhueta',
              cell: ({ row }) => decimal(row.original.silhouette),
            },
            {
              accessorKey: 'inertia',
              header: 'Inércia',
              cell: ({ row }) => decimal(row.original.inertia),
            },
            {
              accessorKey: 'stability',
              header: 'Estabilidade (ARI)',
              cell: ({ row }) => decimal(row.original.stability),
            },
            { accessorKey: 'smallest_cluster', header: 'Menor grupo (n)' },
          ]}
        />
      </ReportSection>

      <ReportSection id="perfis-kmeans" title={`Perfis e interpretação · K = ${configuration.k}`}>
        <p>
          Os perfis abaixo descrevem os grupos no histórico conjunto. A coluna “Na seleção” mostra
          quantos jogos de cada grupo aparecem com o filtro atual. Os números dos grupos pertencem à
          configuração escolhida e seguem a ordem decrescente de pontos médios.
        </p>
        <ul className="kmeans-highlights">
          {highlightMetrics.map((code) => {
            const max = Math.max(...clusters.map((cluster) => cluster.means[code]))
            const leaders = clusters.filter((cluster) => cluster.means[code] === max)
            return (
              <li key={code}>
                <strong>{metricLabels[code]}:</strong>{' '}
                {leaders.map((cluster) => label(cluster.id)).join(' e ')} com média de{' '}
                {decimal(max)} por jogo.
              </li>
            )
          })}
          <li>
            <strong>Proximidade do perfil médio:</strong> {label(nearest.id)} é o mais próximo da
            referência ({decimal(nearest.balance_distance)} desvios-padrão RMS).{' '}
            {nearest.balance_distance <= limit
              ? `Ele atende ao limite exploratório de ${decimal(limit)}.`
              : `Nenhum grupo atende ao limite exploratório de ${decimal(limit)}.`}
          </li>
        </ul>
        <p>
          {label(pointsLeader.id)} tem a maior média de pontos e registra{' '}
          {decimal(pointsLeader.means.AST)} assistências por jogo. {label(reboundingLeader.id)} tem
          a maior média de rebotes ({decimal(reboundingLeader.means.REB)}) e pontua{' '}
          {decimal(reboundingLeader.means.PTS)} por jogo, ante {decimal(pointsLeader.means.PTS)} do
          grupo com mais pontos. Roubos, tocos e faltas cobrem apenas parte do desempenho defensivo.
        </p>
        <DataTable
          data={data.team_summaries}
          caption="Pontos e assistências nos históricos de Atlanta e Houston"
          columns={[
            { id: 'team', header: 'Time', accessorFn: (row) => teamName(row.team_id) },
            { accessorKey: 'size', header: 'Observações' },
            {
              accessorKey: 'points_mean',
              header: 'PTS / jogo',
              cell: ({ row }) => decimal(row.original.points_mean),
            },
            {
              accessorKey: 'assists_mean',
              header: 'AST / jogo',
              cell: ({ row }) => decimal(row.original.assists_mean),
            },
            {
              accessorKey: 'points_assists_r',
              header: 'Correlação de Pearson',
              cell: ({ row }) => {
                const value = row.original.points_assists_r
                return value === null ? '—' : decimal(value)
              },
            },
          ]}
        />
        <p>
          A correlação descreve como pontos e assistências variaram juntos entre as partidas de cada
          time.
        </p>
        <DataTable
          data={clusters}
          caption="Perfis dos grupos em unidades originais por jogo"
          columns={[
            { accessorKey: 'id', header: 'Grupo' },
            { accessorKey: 'size', header: 'Total (n)' },
            ...teams.map((item) => ({
              id: item.short,
              header: `${item.short} (n)`,
              accessorFn: (row: (typeof clusters)[number]) => profiles[item.id][row.id - 1].size,
            })),
            {
              id: 'selected',
              header: 'Na seleção (n)',
              accessorFn: (row) => visible[row.id - 1].size,
            },
            ...metrics.map((code) => ({
              id: code,
              header: code,
              accessorFn: (row: (typeof clusters)[number]) => row.means[code],
              cell: ({ row }: { row: { original: (typeof clusters)[number] } }) =>
                decimal(row.original.means[code]),
            })),
          ]}
        />
        <details>
          <summary>Ver valores do radar em desvios-padrão</summary>
          <DataTable
            data={clusters}
            caption="Centroides padronizados dos grupos"
            columns={[
              { accessorKey: 'id', header: 'Grupo' },
              ...metrics.map((code) => ({
                id: code,
                header: code,
                accessorFn: (row: (typeof clusters)[number]) => row.standardized_means[code],
                cell: ({ row }: { row: { original: (typeof clusters)[number] } }) =>
                  decimal(row.original.standardized_means[code]),
              })),
            ]}
          />
        </details>
      </ReportSection>

      <ReportSection id="graficos-kmeans" title="Gráficos por grupo">
        <KProfileCharts data={data} games={selected} profiles={visible} metric={metric} />
        <details>
          <summary>Ver quartis, bigodes e observações fora dos bigodes</summary>
          <DataTable
            data={visible}
            caption={`Boxplot de ${metric} por grupo · valores por jogo`}
            columns={[
              { accessorKey: 'id', header: 'Grupo' },
              ...['Bigode inferior', 'Q1', 'Mediana', 'Q3', 'Bigode superior'].map(
                (heading, index) => ({
                  id: heading,
                  header: heading,
                  accessorFn: (row: (typeof visible)[number]) =>
                    row.distributions[metric]?.box[index],
                  cell: ({ row }: { row: { original: (typeof visible)[number] } }) => {
                    const distribution = row.original.distributions[metric]
                    return distribution ? decimal(distribution.box[index]) : '—'
                  },
                }),
              ),
              {
                id: 'outliers',
                header: 'Fora dos bigodes (ID e valor)',
                cell: ({ row }) =>
                  row.original.distributions[metric]?.outliers
                    .map((point) => `${point.game_id} · ${decimal(point.value)}`)
                    .join(', ') || '—',
              },
            ]}
          />
        </details>
        <details>
          <summary>Ver faixas e contagens do histograma</summary>
          <DataTable
            data={bounds
              .slice(0, -1)
              .map((start, index) => ({ start, end: bounds[index + 1], index }))}
            caption={`Contagem por faixa de ${metric} por jogo`}
            columns={[
              {
                id: 'range',
                header: 'Faixa [início, fim)',
                cell: ({ row }) =>
                  `${row.original.index + 1} · [${decimal(row.original.start)}, ${decimal(row.original.end)}${row.original.index === bounds.length - 2 ? ']' : ')'}`,
              },
              ...visible.map((group) => ({
                id: String(group.id),
                header: label(group.id),
                accessorFn: (row: { index: number }) =>
                  group.distributions[metric]?.histogram[row.index] ?? 0,
              })),
            ]}
          />
        </details>
      </ReportSection>

      <ReportSection id="partidas-kmeans" title="Partidas e atribuições">
        <DataTable
          data={selected}
          caption={`Partidas na seleção · K = ${configuration.k}`}
          search={{
            label: 'Buscar partida',
            text: (row) =>
              `${row.game_id} ${row.matchup} ${row.game_date} ${formatDate(row.game_date)}`,
          }}
          filters={[
            {
              id: 'group',
              label: 'Grupo da partida',
              options: clusters.map((group) => ({
                value: String(group.id),
                label: label(group.id),
              })),
              value: (row) => String(row.group),
            },
          ]}
          columns={[
            { accessorKey: 'game_id', header: 'ID' },
            {
              accessorKey: 'game_date',
              header: 'Data',
              cell: ({ row }) => formatDate(row.original.game_date),
            },
            { id: 'team', header: 'Time', accessorFn: (row) => teamName(row.team_id) },
            { accessorKey: 'matchup', header: 'Confronto' },
            { accessorKey: 'group', header: 'Grupo' },
            ...metrics.map((code) => ({
              id: code,
              header: code,
              accessorFn: (row: AssignedGame) => row.values[code],
              cell: ({ row }: { row: { original: AssignedGame } }) =>
                decimal(row.original.values[code]),
            })),
          ]}
        />
      </ReportSection>

      <ReportSection id="teoria-kmeans" title="Teoria e parâmetros do K-Means">
        <dl className="kmeans-theory">
          <div>
            <dt>Escala e distância euclidiana</dt>
            <dd>
              Cada medida é centralizada pela média conjunta e dividida pelo desvio-padrão
              populacional. A distância entre dois perfis é a raiz quadrada da soma dos quadrados
              das diferenças nas sete coordenadas padronizadas.
            </dd>
          </div>
          <div>
            <dt>Centroide e atribuição</dt>
            <dd>
              O centroide é a média vetorial das observações de um grupo. Cada jogo é atribuído ao
              centroide mais próximo. Em seguida, os centroides são recalculados com as novas
              atribuições.
            </dd>
          </div>
          <div>
            <dt>Custo e convergência</dt>
            <dd>
              A inércia é a soma das distâncias quadráticas de cada observação ao centroide
              atribuído. A atualização alternada reduz o custo até a estabilização, conforme a
              tolerância e o limite de iterações do estimador. Diferentes inícios podem levar a
              mínimos locais diferentes.
            </dd>
          </div>
          <div>
            <dt>Parâmetros</dt>
            <dd>
              K (n_clusters) é escolhido entre 2, 3 e 4 para comparar separações com diferentes
              níveis de detalhe. A inicialização {data.parameters.init} favorece centros iniciais
              espaçados. Usamos {data.parameters.n_init} inicializações e a menor inércia entre
              elas. A semente {data.parameters.random_state} torna a execução reproduzível no
              ambiente fixado.
            </dd>
          </div>
          <div>
            <dt>Silhueta e estabilidade</dt>
            <dd>
              A silhueta compara a distância média ao próprio grupo com a menor distância média a
              outro grupo. Valores próximos de 1 indicam maior separação. Reportamos a média sobre
              as partidas e o índice de Rand ajustado (ARI) médio entre pares de ajustes com
              sementes {data.stability_seeds.join(', ')}. A recomendação prioriza a maior silhueta e
              considera o menor grupo e a estabilidade na leitura.
            </dd>
          </div>
          <div>
            <dt>Perfil equilibrado</dt>
            <dd>
              Usamos a raiz da média dos quadrados das sete coordenadas do centroide. O limite
              exploratório de {decimal(limit)} mede proximidade à referência conjunta. Ele descreve
              o perfil médio do grupo e permite que uma variável individual se afaste dessa
              referência.
            </dd>
          </div>
        </dl>
      </ReportSection>
    </>
  )
}
