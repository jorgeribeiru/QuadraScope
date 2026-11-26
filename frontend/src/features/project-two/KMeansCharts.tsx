import ReactEChartsCore from 'echarts-for-react/esm/core'
import * as echarts from 'echarts/core'
import { BarChart, BoxplotChart, LineChart, RadarChart, ScatterChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsOption } from 'echarts'
import type { Metric } from '@/lib/filters'
import { decimal, formatDate, metricLabels, teams } from '@/lib/format'
import type { KMeansResult } from '@/lib/api'

echarts.use([
  BarChart,
  BoxplotChart,
  LineChart,
  RadarChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
  CanvasRenderer,
])

const colors = ['#376742', '#ad4636', '#38649b', '#76579c']

function Chart({
  title,
  description,
  option,
}: {
  title: string
  description: string
  option: EChartsOption
}) {
  return (
    <figure className="panel kmeans-chart">
      <h3>{title}</h3>
      <div role="img" aria-label={`${title}. ${description}`}>
        <ReactEChartsCore
          echarts={echarts}
          notMerge
          style={{ height: 315 }}
          option={{ animation: false, color: colors, ...option }}
        />
      </div>
      <figcaption>{description}</figcaption>
    </figure>
  )
}

const clusterName = (id: number) => `Grupo ${id}`
const metricUnit = (metric: Metric) => `${metric} / jogo`
export type AssignedGame = KMeansResult['games'][number] & { group: number }
export type ClusterView = KMeansResult['configuration']['profiles'][string][number]

export function KComparisonChart({ scores }: { scores: KMeansResult['scores'] }) {
  return (
    <Chart
      title="Comparação entre K = 2, 3 e 4"
      description="Silhueta média de cada ajuste na base conjunta. Os valores também estão na tabela de comparação."
      option={{
        grid: { top: 55, left: 55, right: 15, bottom: 40, containLabel: true },
        tooltip: { trigger: 'axis', valueFormatter: (value) => decimal(Number(value)) },
        xAxis: {
          type: 'category',
          name: 'Configuração',
          nameLocation: 'middle',
          nameGap: 27,
          data: scores.map((score) => `K = ${score.k}`),
        },
        yAxis: {
          type: 'value',
          min: -1,
          max: 1,
          name: 'Silhueta',
          axisLabel: { formatter: (value: number) => decimal(value) },
        },
        series: [
          {
            type: 'bar',
            name: 'Silhueta',
            barMaxWidth: 55,
            data: scores.map((score) => score.silhouette),
          },
        ],
      }}
    />
  )
}

export function KProfileCharts({
  data,
  games,
  profiles,
  metric,
}: {
  data: KMeansResult
  games: AssignedGame[]
  profiles: ClusterView[]
  metric: Metric
}) {
  const other = metric === 'AST' ? 'PTS' : 'AST'
  const names = profiles.map((profile) => clusterName(profile.id))
  const legend = { top: 8, type: 'scroll' as const }
  const grid = { top: 68, left: 46, right: 26, bottom: 45, containLabel: true }
  const bounds = data.histogram_edges[metric]
  const categories = bounds.slice(0, -1).map((_, i) => `Faixa ${i + 1}`)
  const box = profiles.flatMap((profile) => {
    const distribution = profile.distributions[metric]
    return distribution ? [{ profile, distribution }] : []
  })
  const radarRange = Math.max(
    1,
    ...data.configuration.clusters.flatMap((group) =>
      data.metrics.map((code) => Math.abs(group.standardized_means[code])),
    ),
  )
  return (
    <div className="kmeans-charts">
      <Chart
        title={`Dispersão · ${metricLabels[metric]} × ${metricLabels[other]}`}
        description="Cada ponto é uma observação time-partida. A tabela de partidas identifica os pontos e seus valores."
        option={{
          legend,
          grid,
          tooltip: { trigger: 'item' },
          xAxis: {
            type: 'value',
            scale: true,
            name: metricUnit(metric),
            nameLocation: 'middle',
            nameGap: 31,
          },
          yAxis: { type: 'value', scale: true, name: metricUnit(other) },
          series: profiles.map(({ id }) => ({
            type: 'scatter',
            name: clusterName(id),
            symbolSize: 8,
            data: games
              .filter((game) => game.group === id)
              .map((game) => ({
                name: `${game.matchup} · ${formatDate(game.game_date)}`,
                value: [game.values[metric], game.values[other]],
              })),
          })),
        }}
      />
      <Chart
        title={`Boxplot por grupo · ${metricLabels[metric]}`}
        description="Q1, mediana, Q3 e bigodes de 1,5 × IQR. Os pontos isolados marcam observações além dos bigodes. Grupos vazios na seleção ficam na tabela."
        option={{
          legend,
          grid,
          tooltip: { trigger: 'item' },
          xAxis: {
            type: 'category',
            name: 'Grupo',
            nameLocation: 'middle',
            nameGap: 30,
            data: box.map(({ profile }) => clusterName(profile.id)),
          },
          yAxis: { type: 'value', scale: true, name: metricUnit(metric) },
          series: [
            {
              type: 'boxplot',
              name: 'Quartis e bigodes',
              data: box.map(({ distribution }) => distribution.box),
            },
            {
              type: 'scatter',
              name: 'Fora dos bigodes',
              data: box.flatMap(({ profile, distribution }) =>
                distribution.outliers.map((point) => ({
                  name: point.game_id,
                  value: [clusterName(profile.id), point.value],
                })),
              ),
            },
          ],
        }}
      />
      <Chart
        title="Radar dos perfis médios"
        description="Centroides das sete variáveis em desvios-padrão da referência conjunta. Zero representa a média do recorte. A tabela de perfis traz os valores."
        option={{
          legend,
          tooltip: { trigger: 'item', valueFormatter: (value) => decimal(Number(value)) },
          radar: {
            center: ['50%', '57%'],
            radius: '57%',
            indicator: data.metrics.map((code) => ({
              name: code,
              min: -radarRange,
              max: radarRange,
            })),
          },
          series: [
            {
              type: 'radar',
              data: data.configuration.clusters.map((cluster) => ({
                name: clusterName(cluster.id),
                value: data.metrics.map((code) => cluster.standardized_means[code]),
              })),
            },
          ],
        }}
      />
      <Chart
        title={`Histograma · ${metricLabels[metric]}`}
        description="Contagem de observações por faixa da variável. As faixas são comuns a todos os grupos e estão descritas na tabela de distribuição."
        option={{
          legend,
          grid,
          tooltip: { trigger: 'axis' },
          xAxis: {
            type: 'category',
            name: `Faixa de ${metricUnit(metric)}`,
            nameLocation: 'middle',
            nameGap: 34,
            data: categories,
          },
          yAxis: { type: 'value', minInterval: 1, name: 'Observações' },
          series: profiles.map(({ id, distributions }) => ({
            type: 'bar',
            name: clusterName(id),
            data: distributions[metric]?.histogram ?? categories.map(() => 0),
          })),
        }}
      />
      <Chart
        title="Evolução dos grupos no período"
        description="As linhas ligam partidas consecutivas de cada equipe. O eixo vertical identifica grupos da configuração atual. Datas e atribuições constam na tabela de partidas."
        option={{
          legend,
          grid,
          useUTC: true,
          tooltip: { trigger: 'item' },
          color: ['#ad4636', '#956019'],
          xAxis: { type: 'time', name: 'Data da partida', nameLocation: 'middle', nameGap: 34 },
          yAxis: { type: 'category', name: 'Grupo', data: names },
          series: teams.flatMap((team) => {
            const selected = games.filter((game) => game.team_id === team.id)
            return selected.length
              ? [
                  {
                    type: 'line' as const,
                    name: team.short,
                    itemStyle: { color: team.className === 'atlanta' ? '#ad4636' : '#956019' },
                    data: selected.map((game) => ({
                      name: `${game.matchup} · ${formatDate(game.game_date)}`,
                      value: [game.game_date, clusterName(game.group)],
                    })),
                  },
                ]
              : []
          }),
        }}
      />
      <Chart
        title="Quantidade de jogos por grupo"
        description="Contagem de observações time-partida na seleção atual. Os totais aparecem também na tabela de perfis."
        option={{
          grid,
          tooltip: { trigger: 'axis' },
          xAxis: {
            type: 'category',
            name: 'Grupo',
            nameLocation: 'middle',
            nameGap: 30,
            data: names,
          },
          yAxis: { type: 'value', minInterval: 1, name: 'Observações' },
          series: [
            {
              type: 'bar',
              name: 'Observações',
              barMaxWidth: 58,
              data: profiles.map((profile) => profile.size),
            },
          ],
        }}
      />
    </div>
  )
}
