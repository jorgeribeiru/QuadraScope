import ReactEChartsCore from 'echarts-for-react/esm/core'
import * as echarts from 'echarts/core'
import {
  BarChart,
  BoxplotChart,
  HeatmapChart,
  LineChart,
  RadarChart,
  ScatterChart,
} from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsOption } from 'echarts'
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
import type { ClusteringResult, ProjectTwoComparison } from '@/lib/api'
import {
  CLUSTER_COLORS,
  NOISE_COLOR,
  clusterColor,
  clusterName,
  monthlyClusterShares,
} from './helpers'

echarts.use([
  BarChart,
  BoxplotChart,
  HeatmapChart,
  LineChart,
  RadarChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
])

function Chart({
  title,
  description,
  option,
  height = 325,
}: {
  title: string
  description: string
  option: EChartsOption
  height?: number
}) {
  return (
    <figure className="panel kmeans-chart">
      <h3>{title}</h3>
      <div role="img" aria-label={`${title}. ${description}`}>
        <ReactEChartsCore
          echarts={echarts}
          notMerge
          style={{ height }}
          option={{ animation: false, color: CLUSTER_COLORS, ...option }}
        />
      </div>
      <figcaption>{description}</figcaption>
    </figure>
  )
}

export type AssignedObservation = ClusteringResult['observations'][number] & {
  group: number
  posterior: number | null
}
export type ClusterViewItem = ClusteringResult['configuration']['profiles'][string][number]

export function ConfigComparisonChart({
  algorithm,
  algorithmName,
  scores,
}: {
  algorithm: ClusteringResult['algorithm']
  algorithmName: string
  scores: ClusteringResult['scores']
}) {
  const isDbscan = algorithm === 'dbscan'
  const labels = scores.map((score) => score.label)
  return (
    <Chart
      title={
        isDbscan
          ? `Comparação de configurações · ${algorithmName} (Silhueta × Cobertura)`
          : `Comparação entre K = 2, 3 e 4 · ${algorithmName}`
      }
      description={
        isDbscan
          ? 'Barras mostram a silhueta média sobre observações agrupadas (ausente quando < 2 grupos); linha mostra a cobertura (% não-ruído).'
          : 'Silhueta média e estabilidade por subamostragem (ARI) em cada configuração K. Os valores exatos constam na tabela abaixo.'
      }
      option={{
        legend: { top: 6, type: 'scroll' },
        grid: { top: 56, left: 56, right: 56, bottom: 48, containLabel: true },
        tooltip: { trigger: 'axis' },
        xAxis: {
          type: 'category',
          name: isDbscan ? 'Parâmetros (eps · min_samples)' : 'Configuração (K)',
          nameLocation: 'middle',
          nameGap: 32,
          data: labels,
        },
        yAxis: isDbscan
          ? [
              {
                type: 'value',
                min: -0.2,
                max: 1,
                name: 'Silhueta (adim.)',
                axisLabel: { formatter: (value: number) => decimal(value) },
              },
              {
                type: 'value',
                min: 0,
                max: 100,
                name: 'Cobertura (%)',
                axisLabel: { formatter: (value: number) => `${value}%` },
              },
            ]
          : {
              type: 'value',
              min: -0.2,
              max: 1,
              name: 'Índice (adimensional)',
              axisLabel: { formatter: (value: number) => decimal(value) },
            },
        series: isDbscan
          ? [
              {
                type: 'bar',
                name: 'Silhueta (não-ruído)',
                yAxisIndex: 0,
                barMaxWidth: 46,
                data: scores.map((score) => score.silhouette),
              },
              {
                type: 'line',
                name: 'Cobertura (%)',
                yAxisIndex: 1,
                symbolSize: 8,
                data: scores.map((score) => Number((score.coverage * 100).toFixed(1))),
              },
            ]
          : [
              {
                type: 'bar',
                name: 'Silhueta média',
                barMaxWidth: 48,
                data: scores.map((score) => score.silhouette),
              },
              {
                type: 'line',
                name: 'Estabilidade (ARI subamostra)',
                symbolSize: 8,
                data: scores.map((score) => score.subsample_stability),
              },
            ],
      }}
    />
  )
}

export function DiagnosticChart({ data }: { data: ClusteringResult }) {
  if (data.diagnostics.merge_distances && data.diagnostics.merge_distances.length > 0) {
    const steps = data.diagnostics.merge_distances
    return (
      <Chart
        title="Distâncias de fusão (critério de Ward)"
        description="Aumento da variância intra-cluster nas últimas fusões hierárquicas. Saltos maiores sugerem cortes naturais de K."
        option={{
          legend: { top: 6 },
          grid: { top: 54, left: 56, right: 24, bottom: 46, containLabel: true },
          tooltip: {
            trigger: 'axis',
            valueFormatter: (value) => decimal(Number(value)),
          },
          xAxis: {
            type: 'category',
            name: 'Grupos resultantes após a fusão (K)',
            nameLocation: 'middle',
            nameGap: 30,
            data: steps.map((item) => `K = ${item.resulting_clusters}`),
          },
          yAxis: {
            type: 'value',
            name: 'Distância Ward (z-score)',
            axisLabel: { formatter: (value: number) => decimal(value) },
          },
          series: [
            {
              type: 'line',
              name: 'Distância de fusão Ward',
              symbolSize: 8,
              data: steps.map((item) => item.distance),
            },
          ],
        }}
      />
    )
  }

  if (data.diagnostics.k_distance_curves) {
    const entries = Object.entries(data.diagnostics.k_distance_curves)
    const count = entries[0]?.[1].length ?? 0
    return (
      <Chart
        title="Curva k-distância para calibração de eps (DBSCAN)"
        description="Distância euclidiana padronizada ao k-ésimo vizinho mais próximo em ordem crescente. O joelho da curva orienta a faixa de eps."
        option={{
          legend: { top: 6, type: 'scroll' },
          grid: { top: 54, left: 56, right: 24, bottom: 46, containLabel: true },
          tooltip: {
            trigger: 'axis',
            valueFormatter: (value) => decimal(Number(value)),
          },
          xAxis: {
            type: 'category',
            name: 'Observações ordenadas (índice)',
            nameLocation: 'middle',
            nameGap: 30,
            data: Array.from({ length: count }, (_, idx) => String(idx + 1)),
          },
          yAxis: {
            type: 'value',
            name: 'k-distância (z-score)',
            axisLabel: { formatter: (value: number) => decimal(value) },
          },
          series: entries.map(([name, values]) => ({
            type: 'line',
            name: `Distância (${name})`,
            showSymbol: false,
            data: values,
          })),
        }}
      />
    )
  }

  return null
}

export function ClusteringProfileCharts({
  data,
  observations,
  profiles,
  metric,
  otherMetric,
  highlightedTeam,
}: {
  data: ClusteringResult
  observations: AssignedObservation[]
  profiles: ClusterViewItem[]
  metric: Metric
  otherMetric: Metric
  highlightedTeam: string
}) {
  const isLeague = data.scope === 'league'
  const unitNoun = isLeague ? 'Equipes (n)' : 'Observações (jogos)'
  const metricUnit = (code: Metric) => metricUnits[code]
  const legend = { top: 8, type: 'scroll' as const }
  const grid = { top: 68, left: 52, right: 26, bottom: 48, containLabel: true }
  const bounds = data.histogram_edges[metric]
  const categories = bounds
    .slice(0, -1)
    .map((start, idx) => `${decimal(start)}–${decimal(bounds[idx + 1])}`)
  const validClusters = data.configuration.clusters.filter((cluster) => !cluster.is_noise)
  const allClusterNames = profiles.map((profile) => clusterName(profile.id))

  const boxItems = profiles.flatMap((profile) => {
    const distribution = profile.distributions[metric]
    return distribution ? [{ profile, distribution }] : []
  })

  const radarRange = Math.max(
    1,
    ...validClusters.flatMap((group) =>
      data.metrics.map((code) => Math.abs(group.standardized_means[code])),
    ),
  )

  const monthlyPanels = focusTeams.flatMap((team) => {
    const teamObs = observations.filter((obs) => obs.team_id === team.id)
    return teamObs.length
      ? [
          {
            team,
            rows: monthlyClusterShares(
              teamObs,
              profiles.map((p) => p.id),
            ),
          },
        ]
      : []
  })
  const monthlyNs = monthlyPanels.flatMap(({ rows }) => rows.map((row) => row.n))
  const monthlyWeightNote = monthlyNs.length
    ? ` Com n entre ${Math.min(...monthlyNs)} e ${Math.max(...monthlyNs)}, cada jogo pesa de ${Math.round(100 / Math.max(...monthlyNs))} a ${Math.round(100 / Math.min(...monthlyNs))} pontos percentuais.`
    : ''
  const monthlyNoiseNote = profiles.some((p) => p.is_noise)
    ? ' Ruído do DBSCAN em linha pontilhada cinza.'
    : ''
  const monthLabel = (month: string) =>
    month.endsWith('-11')
      ? 'out–nov'
      : new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
          .format(new Date(`${month}-01T00:00:00Z`))
          .replace('.', '')

  const highlightedSeries =
    isLeague && highlightedTeam !== 'all'
      ? data.team_monthly_series?.find((item) => item.team_id === highlightedTeam)
      : undefined

  return (
    <div className="kmeans-charts">
      <Chart
        title={`Dispersão · ${metricLabels[metric]} × ${metricLabels[otherMetric]}`}
        description={
          isLeague
            ? 'Cada ponto é uma das 30 franquias da NBA. Os marcadores em estrela indicam os centroides dos clusters válidos.'
            : 'Cada ponto é uma observação time-partida. Marcadores em estrela mostram o centroide de cada grupo válido; losangos cinza indicam ruído.'
        }
        option={{
          legend,
          grid,
          tooltip: { trigger: 'item' },
          xAxis: {
            type: 'value',
            scale: true,
            name: metricUnit(metric),
            nameLocation: 'middle',
            nameGap: 32,
          },
          yAxis: {
            type: 'value',
            scale: true,
            name: metricUnit(otherMetric),
          },
          series: [
            ...profiles.map(({ id, is_noise }) => ({
              type: 'scatter' as const,
              name: clusterName(id),
              symbol: is_noise ? 'diamond' : 'circle',
              symbolSize: is_noise ? 9 : isLeague ? 11 : 8,
              itemStyle: { color: clusterColor(id) },
              data: observations
                .filter((obs) => obs.group === id)
                .map((obs) => {
                  const isHighlighted = isLeague && highlightedTeam === obs.team_id
                  return {
                    name: isLeague
                      ? `${obs.team_name} (${obs.team_abbr})`
                      : `${obs.matchup} · ${obs.game_date ? formatDate(obs.game_date) : ''}`,
                    value: [obs.values[metric], obs.values[otherMetric]],
                    symbolSize: isHighlighted ? 16 : undefined,
                    itemStyle: isHighlighted
                      ? { borderColor: '#1b261a', borderWidth: 2.5 }
                      : undefined,
                    label: isLeague
                      ? {
                          show: true,
                          formatter: obs.team_abbr,
                          position: 'top' as const,
                          fontSize: isHighlighted ? 11 : 9,
                          fontWeight: isHighlighted ? ('bold' as const) : ('normal' as const),
                        }
                      : undefined,
                  }
                }),
            })),
            ...(validClusters.length > 0
              ? [
                  {
                    type: 'scatter' as const,
                    name: 'Centroides',
                    symbol: 'pin',
                    symbolSize: 22,
                    itemStyle: { color: '#1b261a' },
                    data: validClusters.map((cluster) => ({
                      name: `Centroide · ${cluster.name}`,
                      value: [cluster.means[metric], cluster.means[otherMetric]],
                    })),
                  },
                ]
              : []),
          ],
        }}
      />

      <Chart
        title={`Boxplot por grupo · ${metricLabels[metric]}`}
        description="Q1, mediana, Q3 e bigodes de 1,5 × IQR. Pontos isolados indicam valores além dos bigodes. Estatísticas descritivas completas (média, DP, IQR, CV) estão na tabela abaixo."
        option={{
          legend,
          grid,
          tooltip: { trigger: 'item' },
          xAxis: {
            type: 'category',
            name: 'Grupo',
            nameLocation: 'middle',
            nameGap: 30,
            data: boxItems.map(({ profile }) => clusterName(profile.id)),
          },
          yAxis: { type: 'value', scale: true, name: metricUnit(metric) },
          series: [
            {
              type: 'boxplot',
              name: 'Quartis e bigodes',
              // ícone neutro na legenda: a cor de cada caixa já identifica o grupo no eixo X
              itemStyle: { color: '#ffffff', borderColor: '#1b261a' },
              data: boxItems.map(({ profile, distribution }) => ({
                value: distribution.box,
                itemStyle: { borderColor: clusterColor(profile.id) },
              })),
            },
            {
              type: 'scatter',
              name: 'Fora dos bigodes',
              itemStyle: { color: '#ad4636' },
              data: boxItems.flatMap(({ profile, distribution }) =>
                distribution.outliers.map((point) => ({
                  name: `${point.label} (${point.item_id})`,
                  value: [clusterName(profile.id), point.value],
                })),
              ),
            },
          ],
        }}
      />

      <Chart
        title="Radar dos perfis médios (z-score)"
        description="Centroides padronizados nas sete variáveis (desvios-padrão em relação à média do recorte; zero = média geral). Ruído do DBSCAN é detalhado na tabela de perfis."
        option={{
          legend,
          tooltip: { trigger: 'item', valueFormatter: (value) => `${decimal(Number(value))} DP` },
          radar: {
            center: ['50%', '58%'],
            radius: '56%',
            indicator: data.metrics.map((code) => ({
              name: `${code} (DP)`,
              min: -radarRange,
              max: radarRange,
            })),
          },
          series: [
            {
              type: 'radar',
              data: validClusters.map((cluster) => ({
                name: cluster.name,
                lineStyle: { color: clusterColor(cluster.id) },
                itemStyle: { color: clusterColor(cluster.id) },
                value: data.metrics.map((code) => cluster.standardized_means[code]),
              })),
            },
          ],
        }}
      />

      <Chart
        title={`Histograma · ${metricLabels[metric]}`}
        description="Distribuição por oito faixas comuns da variável selecionada, segmentada por grupo. Os limites exatos das faixas constam na tabela expansível abaixo."
        option={{
          legend,
          // bottom maior: rótulos girados a 45° ocupam ~50px abaixo do eixo, mais o título
          grid: { ...grid, bottom: 76 },
          tooltip: { trigger: 'axis' },
          xAxis: {
            type: 'category',
            name: `Faixa (${metricUnit(metric)})`,
            nameLocation: 'middle',
            nameGap: 64,
            data: categories,
            axisLabel: { interval: 0, rotate: 45, fontSize: 10 },
          },
          yAxis: { type: 'value', minInterval: 1, name: unitNoun },
          series: profiles.map(({ id, distributions }) => ({
            type: 'bar',
            name: clusterName(id),
            itemStyle: { color: clusterColor(id) },
            data: distributions[metric]?.histogram ?? categories.map(() => 0),
          })),
        }}
      />

      {isLeague && data.configuration.monthly_cluster_series ? (
        <Chart
          title={`Evolução mensal dos clusters · ${metricLabels[metric]}`}
          description="Média mensal da variável pelos integrantes de cada grupo (composição fixa definida na temporada completa). Ao selecionar uma equipe, sua curva aparece tracejada."
          option={{
            legend,
            grid,
            tooltip: {
              trigger: 'axis',
              valueFormatter: (value) =>
                value === null || value === undefined ? '—' : `${decimal(Number(value))} ${metric}`,
            },
            xAxis: {
              type: 'category',
              name: 'Mês da temporada',
              nameLocation: 'middle',
              nameGap: 32,
              data: data.configuration.monthly_cluster_series[0]?.points.map((p) => p.label) ?? [],
            },
            yAxis: { type: 'value', scale: true, name: metricUnit(metric) },
            series: [
              ...data.configuration.monthly_cluster_series.map((series) => ({
                type: 'line' as const,
                name: clusterName(series.cluster_id),
                symbolSize: 7,
                itemStyle: { color: clusterColor(series.cluster_id) },
                lineStyle: series.is_noise ? { type: 'dotted' as const, width: 2 } : { width: 2.5 },
                data: series.points.map((point) => point.means[metric]),
              })),
              ...(highlightedSeries
                ? [
                    {
                      type: 'line' as const,
                      name: `${highlightedSeries.team_abbr} (seleção)`,
                      symbolSize: 8,
                      itemStyle: { color: '#1b261a' },
                      lineStyle: { type: 'dashed' as const, width: 3 },
                      data: highlightedSeries.points.map((point) => point.means[metric]),
                    },
                  ]
                : []),
            ],
          }}
        />
      ) : (
        <Chart
          title="Evolução dos grupos ao longo da temporada"
          description={`Percentual dos jogos de cada equipe atribuídos a cada grupo, mês a mês (outubro somado a novembro por ter poucos jogos; n = jogos no mês).${monthlyWeightNote}${monthlyNoiseNote}`}
          height={66 + monthlyPanels.length * 230}
          option={{
            legend,
            tooltip: {
              trigger: 'axis',
              valueFormatter: (value) => `${decimal(Number(value))}%`,
            },
            grid: monthlyPanels.map((_, idx) => ({
              top: 66 + idx * 230,
              height: 150,
              left: 52,
              right: 26,
            })),
            xAxis: monthlyPanels.map(({ rows }, idx) => ({
              type: 'category' as const,
              gridIndex: idx,
              data: rows.map((row) => `${monthLabel(row.month)}\n(n=${row.n})`),
              axisLabel: { interval: 0, fontSize: 10 },
              ...(idx === monthlyPanels.length - 1
                ? { name: 'Mês da temporada', nameLocation: 'middle' as const, nameGap: 40 }
                : {}),
            })),
            yAxis: monthlyPanels.map(({ team }, idx) => ({
              type: 'value' as const,
              gridIndex: idx,
              min: 0,
              max: 100,
              name: `${team.short} · % dos jogos`,
              axisLabel: { formatter: '{value}%' },
            })),
            series: monthlyPanels.flatMap(({ rows }, idx) =>
              profiles.map(({ id, is_noise }) => ({
                type: 'line' as const,
                name: clusterName(id),
                xAxisIndex: idx,
                yAxisIndex: idx,
                symbolSize: 7,
                itemStyle: { color: clusterColor(id) },
                lineStyle: is_noise ? { type: 'dotted' as const, width: 2 } : { width: 2.5 },
                data: rows.map((row) => row.shares[id]),
              })),
            ),
          }}
        />
      )}

      <Chart
        title={isLeague ? 'Quantidade de equipes por grupo' : 'Quantidade de jogos por grupo'}
        description={
          isLeague
            ? 'Número de franquias da NBA atribuídas a cada grupo na configuração atual (barra cinza indica ruído no DBSCAN).'
            : 'Contagem de observações time-partida na seleção atual (barra cinza indica ruído no DBSCAN).'
        }
        option={{
          legend,
          grid,
          tooltip: { trigger: 'item' },
          xAxis: {
            type: 'category',
            name: 'Grupo',
            nameLocation: 'middle',
            nameGap: 30,
            data: allClusterNames,
          },
          yAxis: { type: 'value', minInterval: 1, name: unitNoun },
          // uma série por grupo (empilhadas) para a legenda mostrar a cor de cada grupo
          series: profiles.map((profile) => ({
            type: 'bar' as const,
            name: clusterName(profile.id),
            stack: 'total',
            barMaxWidth: 56,
            itemStyle: { color: clusterColor(profile.id) },
            data: profiles.map((other) => (other.id === profile.id ? profile.size : '-')),
          })),
        }}
      />
    </div>
  )
}

export function MethodSilhouetteChart({
  rows,
}: {
  rows: ProjectTwoComparison['summary']['algorithms']
}) {
  return (
    <Chart
      title="Silhueta e cobertura dos 5 algoritmos (configurações recomendadas)"
      description="Barras indicam a silhueta média (eixo esquerdo); a linha indica o percentual de observações agrupadas sem ruído (eixo direito)."
      option={{
        legend: { top: 6, type: 'scroll' },
        grid: { top: 56, left: 56, right: 56, bottom: 52, containLabel: true },
        tooltip: { trigger: 'axis' },
        xAxis: {
          type: 'category',
          name: 'Algoritmo',
          nameLocation: 'middle',
          nameGap: 36,
          data: rows.map((row) => row.algorithm_name.replace(' (Ward)', '').replace(' (GMM)', '')),
        },
        yAxis: [
          {
            type: 'value',
            min: 0,
            max: 0.4,
            name: 'Silhueta (adim.)',
            axisLabel: { formatter: (value: number) => decimal(value) },
          },
          {
            type: 'value',
            min: 0,
            max: 100,
            name: 'Cobertura (%)',
            axisLabel: { formatter: (value: number) => `${value}%` },
          },
        ],
        series: [
          {
            type: 'bar',
            name: 'Silhueta',
            yAxisIndex: 0,
            barMaxWidth: 48,
            data: rows.map((row, idx) => ({
              value: row.silhouette,
              itemStyle: { color: CLUSTER_COLORS[idx % CLUSTER_COLORS.length] },
            })),
          },
          {
            type: 'line',
            name: 'Cobertura (%)',
            yAxisIndex: 1,
            symbolSize: 9,
            itemStyle: { color: '#1b261a' },
            data: rows.map((row) => Number((row.coverage * 100).toFixed(1))),
          },
        ],
      }}
    />
  )
}

export function AgreementHeatmapChart({ summary }: { summary: ProjectTwoComparison['summary'] }) {
  const names = summary.algorithms.map((row) => row.algorithm.toUpperCase())
  const idxByAlgo = Object.fromEntries(summary.algorithms.map((row, idx) => [row.algorithm, idx]))
  const cells = summary.agreement_matrix.map((cell) => ({
    value: [
      idxByAlgo[cell.algorithm_b],
      idxByAlgo[cell.algorithm_a],
      cell.ari == null ? 0 : Number(cell.ari.toFixed(4)),
    ],
    evaluatedN: cell.evaluated_n,
    coverageRatio: cell.coverage_ratio,
    rawAri: cell.ari ?? null,
  }))
  return (
    <Chart
      title="Concordância entre algoritmos (Índice de Rand Ajustado · ARI)"
      description="ARI par-a-par entre as partições recomendadas (1,0000 = partições idênticas; 0,0000 = concordância ao acaso). Pares com DBSCAN avaliam a interseção não-ruído."
      height={340}
      option={{
        grid: { top: 24, left: 84, right: 64, bottom: 56, containLabel: true },
        tooltip: {
          position: 'top',
          formatter: (params: unknown) => {
            const p = params as {
              data: {
                value: [number, number, number]
                evaluatedN: number
                coverageRatio: number
                rawAri: number | null
              }
            }
            const [col, row] = p.data.value
            const ariText = p.data.rawAri === null ? '—' : decimal4(p.data.rawAri)
            return `${names[row]} × ${names[col]}<br/>ARI: <strong>${ariText}</strong><br/>Avaliado em n = ${p.data.evaluatedN} (${percent(p.data.coverageRatio)})`
          },
        },
        xAxis: {
          type: 'category',
          name: 'Algoritmo B',
          nameLocation: 'middle',
          nameGap: 32,
          data: names,
          splitArea: { show: true },
        },
        yAxis: {
          type: 'category',
          name: 'Algoritmo A',
          data: names,
          splitArea: { show: true },
        },
        visualMap: {
          min: 0,
          max: 1,
          text: ['ARI = 1,00', 'ARI = 0,00'],
          calculable: false,
          orient: 'vertical',
          right: 6,
          top: 'center',
          inRange: { color: ['#f3f6ee', '#b7d0b3', '#376742'] },
        },
        series: [
          {
            type: 'heatmap',
            name: 'ARI',
            data: cells,
            label: {
              show: true,
              formatter: (params: unknown) => {
                const p = params as { data: { rawAri: number | null } }
                return p.data.rawAri === null ? '—' : decimal(p.data.rawAri)
              },
            },
          },
        ],
      }}
    />
  )
}

export function CompositionChart({ summary }: { summary: ProjectTwoComparison['summary'] }) {
  const maxClusters = Math.max(...summary.algorithms.map((row) => row.cluster_sizes.length), 1)
  const total = summary.observation_count
  const series = [
    ...Array.from({ length: maxClusters }, (_, idx) => ({
      type: 'bar' as const,
      stack: 'total',
      name: `Grupo ${idx + 1}`,
      itemStyle: { color: CLUSTER_COLORS[idx % CLUSTER_COLORS.length] },
      data: summary.algorithms.map((row) =>
        Number((((row.cluster_sizes[idx] ?? 0) / total) * 100).toFixed(1)),
      ),
    })),
    {
      type: 'bar' as const,
      stack: 'total',
      name: 'Ruído (-1)',
      itemStyle: { color: NOISE_COLOR },
      data: summary.algorithms.map((row) => Number(((row.noise_count / total) * 100).toFixed(1))),
    },
  ]
  return (
    <Chart
      title="Distribuição percentual dos grupos e ruído por algoritmo"
      description="Proporção de observações em cada grupo válido (ordenados por PTS médio) e parcela classificada como ruído no DBSCAN."
      option={{
        legend: { top: 6, type: 'scroll' },
        grid: { top: 54, left: 100, right: 24, bottom: 44, containLabel: true },
        tooltip: { trigger: 'axis', valueFormatter: (value) => `${decimal(Number(value))}%` },
        xAxis: {
          type: 'value',
          min: 0,
          max: 100,
          name: 'Participação no recorte (%)',
          nameLocation: 'middle',
          nameGap: 28,
        },
        yAxis: {
          type: 'category',
          name: 'Algoritmo',
          data: summary.algorithms.map((row) => row.algorithm.toUpperCase()),
        },
        series,
      }}
    />
  )
}
