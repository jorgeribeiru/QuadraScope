import { describe, expect, it } from 'vitest'
import { monthlyClusterShares } from '@/features/project-two/helpers'

describe('monthlyClusterShares', () => {
  it('soma outubro a novembro, ordena os meses e calcula a parcela de cada grupo', () => {
    const rows = monthlyClusterShares(
      [
        { game_date: '2026-01-05', group: 2 },
        { game_date: '2025-10-22', group: 1 },
        { game_date: '2025-11-03', group: 2 },
        { game_date: '2025-11-09', group: -1 },
        { game_date: '2025-10-30', group: 1 },
        { game_date: null, group: 1 },
      ],
      [1, 2, -1],
    )
    expect(rows.map((r) => [r.month, r.n])).toEqual([
      ['2025-11', 4],
      ['2026-01', 1],
    ])
    expect(rows[0].shares).toEqual({ 1: 50, 2: 25, [-1]: 25 })
    expect(rows[1].shares).toEqual({ 1: 0, 2: 100, [-1]: 0 })
  })
})
