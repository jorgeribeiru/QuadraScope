export const CLUSTER_COLORS = ['#376742', '#ad4636', '#38649b', '#76579c', '#b46f21', '#2f7f8c']
export const NOISE_COLOR = '#7a8378'

export function clusterColor(id: number): string {
  if (id === -1) return NOISE_COLOR
  return CLUSTER_COLORS[(id - 1) % CLUSTER_COLORS.length]
}

export function clusterName(id: number): string {
  return id === -1 ? 'Ruído' : `Grupo ${id}`
}

export type MonthlyShare = { month: string; n: number; shares: Record<number, number> }

// Parcela (%) dos jogos de cada grupo por mês. Outubro (início da temporada, poucos jogos)
// é somado a novembro para não gerar percentuais com n muito pequeno.
export function monthlyClusterShares(
  observations: { game_date?: string | null; group: number }[],
  clusterIds: number[],
): MonthlyShare[] {
  const byMonth = new Map<string, number[]>()
  for (const obs of observations) {
    if (!obs.game_date) continue
    const raw = obs.game_date.slice(0, 7)
    const month = raw.endsWith('-10') ? `${raw.slice(0, 4)}-11` : raw
    byMonth.set(month, [...(byMonth.get(month) ?? []), obs.group])
  }
  return [...byMonth.keys()].sort().map((month) => {
    const groups = byMonth.get(month)!
    return {
      month,
      n: groups.length,
      shares: Object.fromEntries(
        clusterIds.map((id) => [id, (100 * groups.filter((g) => g === id).length) / groups.length]),
      ),
    }
  })
}
