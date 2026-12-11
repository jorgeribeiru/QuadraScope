import type { api } from '@/lib/api'

export type Report = Extract<Awaited<ReturnType<typeof api.selection>>, { rankings: unknown }>
type Inputs = Pick<Report, 'rankings' | 'diagnostics'>
export function consensus(report: Inputs, methods: string[], top: number) {
  const ranks = report.rankings
  const perm = Object.entries(report.diagnostics)
    .filter(([, d]) => d.permutation != null)
    .sort((a, b) => b[1].permutation! - a[1].permutation!)
  const positions = Object.fromEntries(
    perm.map(([name, d]) => [name, 1 + perm.findIndex(([, v]) => v.permutation === d.permutation)]),
  )
  const relevance = methods.filter((m) => m !== 'vif')
  const rankedMethods = relevance.length ? relevance : methods
  const denominators = new Map(
    rankedMethods.map((method) => {
      const count =
        method === 'permutation'
          ? perm.length
          : ranks[method].filter((item) => item.position != null).length
      return [method, Math.max(1, count - 1)]
    }),
  )
  // Com até 17 candidatas e sete métodos, o produto cabe em um inteiro exato.
  // Somar com denominador comum mantém o empate em qualquer ordem de escolha.
  const commonDenominator = [...denominators.values()].reduce((product, n) => product * n, 1)
  return Object.keys(report.diagnostics)
    .map((name) => {
      const cells: (string | number)[] = [name]
      const scores: number[] = []
      let hits = 0
      for (const m of methods) {
        const r = ranks[m]?.find((v) => v.feature === name)
        const pos = m === 'permutation' ? positions[name] : r?.position
        cells.push(pos ?? (r?.score === 0 ? 'Fora da seleção' : '—'))
        const denominator = denominators.get(m)
        if (denominator === undefined) continue
        if (pos != null) {
          scores.push((pos - 1) * (commonDenominator / denominator))
          if (pos <= top) hits++
        } else if (m === 'lasso' && r?.score === 0 && relevance.length > 1) {
          scores.push(commonDenominator)
        }
      }
      const eligible = rankedMethods.length > 0 && scores.length === rankedMethods.length
      const mean = eligible
        ? scores.reduce((a, b) => a + b, 0) / (scores.length * commonDenominator)
        : Infinity
      return { name, cells, hits, mean }
    })
    .sort((a, b) => a.mean - b.mean || a.name.localeCompare(b.name))
}
