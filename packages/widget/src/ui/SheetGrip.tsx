import type { SheetStop } from '../layout'

/** The handle on top of a sheet. Dragging it is in useSheetDrag; this is for a tap or a key. */
export function SheetGrip({ stop, onToggle }: { stop?: SheetStop; onToggle?: () => void }) {
  if (!stop) return <span class="sheet-grip" aria-hidden="true" />
  return (
    <button
      type="button"
      class="sheet-grip"
      aria-label={stop === 'tall' ? 'Make smaller' : 'Make taller'}
      onClick={onToggle}
    />
  )
}
