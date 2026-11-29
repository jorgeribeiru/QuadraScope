export const CLUSTER_COLORS = ['#376742', '#ad4636', '#38649b', '#76579c', '#b46f21', '#2f7f8c']
export const NOISE_COLOR = '#7a8378'

export function clusterColor(id: number): string {
  if (id === -1) return NOISE_COLOR
  return CLUSTER_COLORS[(id - 1) % CLUSTER_COLORS.length]
}

export function clusterName(id: number): string {
  return id === -1 ? 'Ruído' : `Grupo ${id}`
}
