import type { ZoneResult } from '../api/types'
import { Legend } from './Legend'
import { WrenchIcon } from './WrenchIcon'
import { SAFETY_STYLE } from './safety'

const COLUMNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const ROWS = Array.from({ length: 16 }, (_, row) => row)

interface GridProps {
  /** null while loading or when the feed is unavailable: every zone is then shown as unknown. */
  zones: ZoneResult[] | null
  selected: string | null
  onSelect: (zone: string) => void
}

export function Grid({ zones, selected, onSelect }: GridProps) {
  const byId = new Map(zones?.map((z) => [z.zone, z]))

  return (
    <div className="overflow-x-auto p-1">
      <div
        role="grid"
        aria-label="Park zones"
        className="grid min-w-[56rem] grid-cols-[1.25rem_repeat(26,minmax(0,1fr))] gap-1"
      >
        {/* Column headings */}
        <div />
        {COLUMNS.map((column) => (
          <div key={column} className="text-center text-xs font-semibold text-slate-500">
            {column}
          </div>
        ))}

        {ROWS.map((row) => (
          <Row key={row} row={row} byId={byId} selected={selected} onSelect={onSelect} />
        ))}

        {/* Legend, lined up with column A rather than the row numbers */}
        <div className="col-span-26 col-start-2 pt-3">
          <Legend />
        </div>
      </div>
    </div>
  )
}

interface RowProps {
  row: number
  byId: Map<string, ZoneResult>
  selected: string | null
  onSelect: (zone: string) => void
}

function Row({ row, byId, selected, onSelect }: RowProps) {
  return (
    <>
      <div className="flex items-center justify-end text-xs font-semibold text-slate-500">{row}</div>
      {COLUMNS.map((column) => {
        const id = `${column}${row}`
        const zone = byId.get(id)
        const safety = zone?.safety ?? 'unknown'
        const style = SAFETY_STYLE[safety]
        const isSelected = selected === id

        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-pressed={isSelected}
            aria-label={`${id}: ${style.label}${zone?.needsMaintenance ? ', needs maintenance' : ''}`}
            title={id}
            className={[
              'flex aspect-square items-center justify-center rounded-sm border transition',
              'hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900',
              style.cell,
              isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : '',
            ].join(' ')}
          >
            {zone?.needsMaintenance && (
              // A white badge keeps the wrench visible on green, red and white cells alike
              <span className="flex h-4/5 w-4/5 items-center justify-center rounded-full bg-white shadow-sm">
                <WrenchIcon className="h-4/5 w-4/5" />
              </span>
            )}
          </button>
        )
      })}
    </>
  )
}