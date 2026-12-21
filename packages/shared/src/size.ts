export type Size = 'phone' | 'tablet' | 'desktop'

export function sizeLabel(width: number): Size {
  if (width < 640) return 'phone'
  if (width < 1024) return 'tablet'
  return 'desktop'
}
