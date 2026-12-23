type Placed = { id: string; x: number; y: number }

export function stepFrom(points: Placed[], id: string, by: 1 | -1): string | null {
  const order = [...points].sort((a, b) => a.y - b.y || a.x - b.x).map((p) => p.id)
  const at = order.indexOf(id)
  if (at < 0 || order.length < 2) return null
  return order[(at + by + order.length) % order.length]
}
