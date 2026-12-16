import { describe, expect, it } from 'vitest'
import { consensus, type Report } from '@/features/project-three/consensus'
const diagnostics = Object.fromEntries(
  ['A', 'B', 'C'].map((name) => [
    name,
    { reason: 'Incluída', extremes: 0, missing: 0, skew: 0, vif_after: 1, vif_before: 1 },
  ]),
)
const rank = (feature: string, position: number | null, score: number | null) => ({
  feature,
  position,
  score,
  top_counts: [0, 0, 0],
})
const data: Pick<Report, 'rankings' | 'diagnostics'> = {
  diagnostics,
  rankings: {
    pearson: [rank('A', 1, 0.8), rank('B', 2, -0.4), rank('C', null, null)],
    lasso: [rank('B', 1, 1), rank('A', null, 0), rank('C', null, 0)],
    vif: [rank('B', 1, 1), rank('A', 2, 5), rank('C', 3, 7)],
  },
}
describe('consenso do Projeto 3', () => {
  it('dá peso igual às posições relativas e preserva indisponibilidade', () => {
    const rows = consensus(data, ['pearson', 'vif', 'lasso'], 3)
    expect(rows.map((r) => r.mean)).toEqual([0.5, 0.5, Infinity])
    expect(rows.map((r) => r.hits)).toEqual([1, 2, 0])
  })
  it('preserva os zeros fora da seleção individual e permite VIF isolado', () => {
    expect(
      consensus(data, ['lasso'], 3)
        .filter((r) => Number.isFinite(r.mean))
        .map((r) => r.name),
    ).toEqual(['B'])
    expect(consensus(data, ['vif'], 3).map((r) => r.name)).toEqual(['B', 'A', 'C'])
  })

  it('normaliza o LASSO pela quantidade de candidatas com posição', () => {
    const report = {
      diagnostics,
      rankings: {
        pearson: [rank('C', 1, 0.8), rank('B', 2, 0.5), rank('A', 3, 0.2)],
        lasso: [rank('A', 1, 2), rank('B', 2, 1), rank('C', null, 0)],
      },
    }
    const rows = consensus(report, ['pearson', 'lasso'], 3)
    expect(rows.map((r) => [r.name, r.mean])).toEqual([
      ['A', 0.5],
      ['C', 0.5],
      ['B', 0.75],
    ])
  })

  it('mantém empates exatos ao inverter a ordem dos métodos', () => {
    const candidates = ['A', 'B', ...Array.from({ length: 14 }, (_, i) => `X${i}`)]
    const report = {
      diagnostics: Object.fromEntries(candidates.map((name) => [name, diagnostics.A])),
      rankings: {
        pearson: [
          ...candidates.slice(2, 15).map((name, i) => rank(name, i + 1, 1)),
          rank('A', 14, 0.4),
          rank('B', 15, 0.3),
          rank('X13', 16, 0.2),
        ],
        forest: [
          ...candidates.slice(2, 13).map((name, i) => rank(name, i + 1, 1)),
          rank('B', 12, 0.4),
          rank('A', 13, 0.3),
          ...candidates.slice(13).map((name, i) => rank(name, i + 14, 0.2)),
        ],
        lasso: [rank('A', null, 0), rank('B', null, 0)],
      },
    }
    for (const methods of [
      ['pearson', 'forest', 'lasso'],
      ['lasso', 'forest', 'pearson'],
    ]) {
      const rows = consensus(report, methods, 3)
      expect(rows.slice(0, 2).map((r) => [r.name, r.mean])).toEqual([
        ['A', 8 / 9],
        ['B', 8 / 9],
      ])
    }
  })
})
