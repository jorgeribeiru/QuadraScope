import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { DataTable } from '@/components/DataTable'
import { Loading, ErrorState } from '@/components/States'
import { api, ApiError } from '@/lib/api'

import { consensus, type Report } from './consensus'

const metaKey = ['projeto-3', 'meta'] as const
const rules: Record<string, [string, string]> = {
  pearson: [
    'Pearson',
    'Maior |r| linear. O sinal indica a direção. Adotamos |r| ≥ 0,7 como forte. O p-valor bivariado é exploratório.',
  ],
  spearman: [
    'Spearman',
    'Maior |ρ| entre os postos, com posição média nos empates. Detecta associação monotônica crescente ou decrescente.',
  ],
  p_value: [
    'p-valor',
    'Menor p ajustado por Holm no teste de coeficiente zero, mantendo as demais candidatas no modelo. Regressão múltipla com intercepto e erros HAC de quatro jogos. Referência exploratória de 5%.',
  ],
  vif: [
    'VIF',
    'Menor 1/(1 − R²) ao explicar a candidata pelas demais. Valores a partir de 5 indicam multicolinearidade elevada.',
  ],
  mi: [
    'Informação mútua',
    'Maior informação estimada em nats, com três vizinhos e semente 42. Detecta dependência não linear, sem indicar direção.',
  ],
  forest: [
    'Random Forest',
    'Maior redução média de impureza nas 48 árvores, mínimo de quatro jogos por folha e semente 42.',
  ],
  lasso: [
    'LASSO',
    'Maior magnitude do coeficiente após padronização no treino. Penalização L1 escolhida pelo menor MAE em validação temporal. Coeficientes zero ficam fora da seleção.',
  ],
}
const labels: Record<string, string> = {
  baseline: 'Média histórica (cinco jogos)',
  forest: 'Random Forest',
  lasso: 'LASSO',
}
const fmt = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('pt-BR', { maximumSignificantDigits: 4 })
const methodName = (m: string) => rules[m]?.[0] ?? 'Permutação (RF)'
type Cell = string | number | null | undefined
function interpret(method: string, variable: string, score: number, p: number | null | undefined) {
  if (method === 'pearson' || method === 'spearman') {
    const sign = score < 0 ? 'negativa' : 'positiva'
    const strength =
      Math.abs(score) >= 0.7 ? 'forte' : Math.abs(score) >= 0.3 ? 'moderada' : 'fraca'
    const test =
      method === 'pearson' && p != null
        ? ` O teste bivariado ${p < 0.05 ? 'apresenta' : 'oferece pouca'} evidência de associação ao nível de 5% (p = ${fmt(p)}).`
        : ''
    return `${variable} está na primeira posição com associação ${sign} ${strength} (${fmt(score)}).${test}`
  }
  if (method === 'p_value')
    return score < 0.05
      ? `${variable} apresenta evidência de contribuição após ajuste pelas demais candidatas (p ajustado = ${fmt(score)}).`
      : `O menor p ajustado é ${fmt(score)}. Nenhuma candidata alcançou o nível de 5% neste ajuste.`
  if (method === 'vif')
    return `${variable} tem o menor fator de inflação de variância (${fmt(score)}) entre as candidatas analisadas.`
  return `${variable} ocupa a primeira posição em ${methodName(method)} com pontuação ${fmt(score)}. A coluna de blocos mostra com que frequência ela se manteve no Top escolhido.`
}
function Grid({ caption, headers, rows }: { caption: string; headers: string[]; rows: Cell[][] }) {
  return (
    <DataTable<Cell[]>
      caption={caption}
      data={rows}
      columns={headers.map((header, i) => ({
        id: String(i),
        header,
        accessorFn: (row: Cell[]) =>
          row[i] === 'Fora da seleção' ? undefined : (row[i] ?? undefined),
        sortUndefined: 'last',
        cell: ({ row }) => {
          const value = row.original[i]
          return typeof value === 'string' ? value : fmt(value)
        },
      }))}
    />
  )
}
function Criteria({ methods }: { methods: string[] }) {
  return (
    <Grid
      caption="Critérios de ordenação"
      headers={['Técnica', 'Critério']}
      rows={methods.map((m) => [
        methodName(m),
        rules[m]?.[1] ??
          'Maior aumento médio do MAE ao permutar a variável nas validações temporais.',
      ])}
    />
  )
}
function Compare({ report, methods, top }: { report: Report; methods: string[]; top: number }) {
  const rows = consensus(report, methods, top)
  const vifOnly = methods.length === 1 && methods[0] === 'vif'
  const compareVif = !vifOnly && methods.includes('vif')
  return (
    <>
      {vifOnly ? (
        <p>O VIF ordena as candidatas do menor para o maior grau de multicolinearidade.</p>
      ) : (
        <p>
          A média das posições relativas dá peso igual às técnicas de relevância escolhidas. Menor
          média indica maior consenso. Uma estimativa ausente impede calcular o consenso da
          candidata.
          {compareVif && ' O VIF aparece na matriz como diagnóstico de redundância.'}
        </p>
      )}
      <Grid
        caption="Posições por técnica e consenso"
        headers={[
          'Variável',
          ...methods.map(methodName),
          vifOnly ? `VIF no Top ${top}` : `Métodos de relevância no Top ${top}`,
          'Média relativa',
          'Posição final',
        ]}
        rows={rows.map((r) => [
          ...r.cells,
          r.hits,
          Number.isFinite(r.mean) ? r.mean : null,
          Number.isFinite(r.mean) ? 1 + rows.findIndex((v) => v.mean === r.mean) : null,
        ])}
      />
      <Criteria methods={methods} />
    </>
  )
}
export default function SelectionReport() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const client = useQueryClient()
  const page = location.pathname.replace(/\/+$/, '').split('/')[2] ?? ''
  const meta = useQuery({
    queryKey: metaKey,
    queryFn: ({ signal }) => api.selectionMeta(signal),
  })
  const team = params.get('time') ?? '1610612737'
  const target = (params.get('alvo') ?? 'PTS') as Report['target']
  const method = params.get('tecnica') ?? 'pearson'
  const top = Number(params.get('top') ?? 5)
  const methods = (params.get('metodos') ?? 'pearson,forest,lasso').split(',').filter(Boolean)
  const valid =
    meta.data &&
    Object.hasOwn(meta.data.teams, team) &&
    meta.data.targets.includes(target) &&
    Object.hasOwn(rules, method) &&
    [3, 5, 10].includes(top) &&
    methods.every((m) => Object.hasOwn(rules, m) || m === 'permutation') &&
    new Set(methods).size === methods.length
  const selection = useQuery({
    queryKey: ['projeto-3', meta.data?.release_id, team, target],
    enabled: Boolean(valid),
    queryFn: async ({ signal }) => {
      const result = await api.selection(team, target, signal)
      if (result.release_id !== meta.data?.release_id) {
        void client.invalidateQueries({ queryKey: metaKey })
        throw new ApiError(
          'Os resultados do Projeto 3 foram atualizados. Consulte a nova versão.',
          409,
          'dataset_changed',
        )
      }
      return result
    },
  })
  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next)
  }
  if (meta.isError) return <ErrorState error={meta.error} retry={() => void meta.refetch()} />
  if (!meta.data) return <Loading />
  if (
    !valid ||
    !['', 'comparacao', 'diagnosticos', 'metodologia'].includes(page) ||
    location.pathname.split('/').filter(Boolean).length > 2
  )
    return (
      <p>
        Seleção ou página desconhecida. <Link to="/projeto-3">Abrir seleção inicial</Link>
      </p>
    )
  const payload = selection.data
  const data = payload && 'rankings' in payload ? payload : undefined
  const ranked = data?.rankings[method].filter((r) => r.position != null && r.position <= top) ?? []
  return (
    <>
      <div className="panel kmeans-controls" role="region" aria-label="Controles da seleção">
        <label className="report-control">
          Time
          <select value={team} onChange={(e) => update('time', e.target.value)}>
            {Object.entries(meta.data.teams)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
        <label className="report-control">
          Variável alvo
          <select value={target} onChange={(e) => update('alvo', e.target.value)}>
            {meta.data.targets.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        {(page === '' || page === 'comparacao') && (
          <label className="report-control">
            Quantidade
            <select value={top} onChange={(e) => update('top', e.target.value)}>
              {[3, 5, 10].map((v) => (
                <option key={v} value={v}>
                  Top {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {page === '' && (
          <label className="report-control">
            Técnica
            <select value={method} onChange={(e) => update('tecnica', e.target.value)}>
              {Object.keys(rules).map((m) => (
                <option key={m} value={m}>
                  {methodName(m)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {selection.isError ? (
        <ErrorState error={selection.error} retry={() => void selection.refetch()} />
      ) : payload && 'reason' in payload ? (
        <p role="status">
          {payload.reason} Jogos utilizáveis: {payload.available}.
        </p>
      ) : !data ? (
        <Loading />
      ) : (
        <section className="panel">
          <h2>
            {meta.data.teams[team]} · {target} no próximo jogo
          </h2>
          <p>
            Cada candidata representa a média dos cinco jogos anteriores. O ranking usa{' '}
            {data.train.n} jogos de desenvolvimento ({data.train.start} a {data.train.end}). Os{' '}
            {data.test.n} jogos seguintes avaliam os modelos.
          </p>
          {page === '' && (
            <>
              <Grid
                caption={`Top ${top} · ${methodName(method)}`}
                headers={['Posição', 'Variável', 'Pontuação', `Blocos no Top ${top} (de 3)`]}
                rows={ranked.map((r) => [
                  r.position!,
                  r.feature,
                  r.score,
                  r.top_counts[[3, 5, 10].indexOf(top)],
                ])}
              />
              {ranked.length > top && (
                <p>O empate na posição de corte inclui todas as variáveis com a mesma pontuação.</p>
              )}
              {ranked[0] && (
                <p>
                  {interpret(
                    method,
                    ranked[0].feature,
                    ranked[0].score!,
                    data.diagnostics[ranked[0].feature].pearson_p,
                  )}
                </p>
              )}
              {ranked.length < top && (
                <p>
                  {ranked.length} candidatas com posição elegível. Coeficientes zerados no LASSO e
                  estimativas indisponíveis ficam fora do ranking.
                </p>
              )}
              <Criteria methods={[method]} />
            </>
          )}
          {page === 'comparacao' && (
            <>
              <fieldset className="comparison-methods">
                <legend>Técnicas da comparação</legend>
                <div className="comparison-method-options">
                  {[...Object.keys(rules), 'permutation'].map((m) => (
                    <label key={m} className="comparison-method-option">
                      <input
                        type="checkbox"
                        checked={methods.includes(m)}
                        onChange={(e) =>
                          update(
                            'metodos',
                            (e.target.checked
                              ? [...methods, m]
                              : methods.filter((v) => v !== m)
                            ).join(','),
                          )
                        }
                      />
                      <span>{methodName(m)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {methods.length ? (
                <Compare report={data} methods={methods} top={top} />
              ) : (
                <p>Escolha pelo menos uma técnica para comparar.</p>
              )}
            </>
          )}
          {page === 'diagnosticos' && (
            <>
              <p>
                O próprio alvo, identificadores, resultados e acumulados pós-jogo ficam fora do
                catálogo. PLUS_MINUS está ausente na fonte. Dependências exatas são removidas antes
                do ajuste. Valores extremos são preservados e contados pela regra de 1,5 IQR.
              </p>
              <Grid
                caption="Tratamento das candidatas no treino"
                headers={[
                  'Variável',
                  'Decisão',
                  'VIF inicial',
                  'VIF final',
                  'Ausentes',
                  'Extremos',
                  'Assimetria',
                  'r com extremos limitados',
                  'p Pearson',
                  'p bruto múltiplo',
                  'Coeficiente múltiplo',
                  'Permutação ΔMAE',
                  'Desvio da permutação',
                ]}
                rows={Object.entries(data.diagnostics).map(([k, d]) => [
                  k,
                  d.reason,
                  d.vif_before,
                  d.vif_after,
                  d.missing,
                  d.extremes,
                  d.skew,
                  d.pearson_trimmed,
                  d.pearson_p,
                  d.p_raw,
                  d.beta,
                  d.permutation,
                  d.permutation_sd,
                ])}
              />
              <p>
                VIF inicial indisponível indica dependência perfeita ou falta de variação. Compare
                Pearson e Spearman quando houver assimetria ou jogos extremos.
              </p>
            </>
          )}
          {page === 'metodologia' && (
            <>
              <Criteria methods={Object.keys(rules)} />
              <p>
                As primeiras cinco partidas formam o histórico. A imputação usa a mediana do treino.
                As posições são calculadas antes do arredondamento e os empates compartilham
                posição. O LASSO usou α = {fmt(data.alpha)}. Cada ajuste usa apenas a equipe
                selecionada.
              </p>
              <Grid
                caption="Validação cronológica"
                headers={['Bloco', 'Treino', 'Validação', 'Jogos de validação']}
                rows={data.folds.map((f, i) => [
                  i + 1,
                  f.train.start + ' a ' + f.train.end,
                  f.validation.start + ' a ' + f.validation.end,
                  f.validation.n,
                ])}
              />
              <Grid
                caption={`Erro absoluto médio no teste · ${data.test.start} a ${data.test.end}`}
                headers={['Modelo', 'MAE em ' + target]}
                rows={Object.entries(data.errors).map(([m, v]) => [labels[m], v])}
              />
              <p>
                A amostra cobre parte de uma temporada. Variáveis correlacionadas podem dividir
                importância nas árvores e alternar posições entre blocos. P-valores e rankings são
                exploratórios. PCA produz componentes e a seleção apresentada preserva as variáveis
                originais.
              </p>
            </>
          )}
        </section>
      )}
    </>
  )
}
