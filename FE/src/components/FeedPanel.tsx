import { useEffect, useState } from 'react'
import type { GridResponse } from '../api/types'
import { formatTime } from '../utils/format'

type Filter = 'all' | 'flagged' | 'zone'

interface FeedPanelProps {
  data: GridResponse
  zoneEvents: number[] | null
  highlighted: number | null
}

/**
 * Every event NUDLS sent, in feed order, with what happened to it.
 * This is the evidence behind every "#n" in the zone panel.
 */
export function FeedPanel({ data, zoneEvents, highlighted }: FeedPanelProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const { received, applied, rejected, warnings } = data.counts
  const balanced = applied + rejected === received

  // Scroll a highlighted event into view
  useEffect(() => {
    if (highlighted === null) return
    document.getElementById(`event-${highlighted}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [highlighted])

  const rows = data.events.filter((event) => {
    if (event.index === highlighted) return true // never hide the event you asked to see
    if (filter === 'flagged') return event.flagCodes.length > 0
    if (filter === 'zone') return zoneEvents?.includes(event.index) ?? false
    return true
  })

  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Feed events</h2>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
          aria-label="Filter events"
        >
          <option value="all">All events</option>
          <option value="flagged">Flagged only</option>
          <option value="zone" disabled={!zoneEvents}>
            Selected zone only
          </option>
        </select>
      </div>

      <p className={`mb-3 rounded px-3 py-2 text-sm ${balanced ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`}>
        {balanced ? '✓' : '✗'} <strong>{received}</strong> received = <strong>{applied}</strong> applied +{' '}
        <strong>{rejected}</strong> rejected · {warnings} warnings
        <span className="block text-xs opacity-75">
          Fetched {formatTime(data.feed.fetchedAt)} from {data.feed.source}
        </span>
      </p>

      <div className="max-h-[32rem] overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-white text-xs text-slate-500">
            <tr>
              <th className="py-1 pr-2">#</th>
              <th className="py-1 pr-2">Time</th>
              <th className="py-1 pr-2">Event</th>
              <th className="py-1">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((event) => {
              const flags = data.flags.filter((f) => f.index === event.index)
              const inZone = zoneEvents?.includes(event.index) ?? false
              return (
                <tr
                  key={event.index}
                  id={`event-${event.index}`}
                  className={[
                    'border-t border-slate-100 align-top',
                    event.index === highlighted ? 'bg-yellow-100' : inZone ? 'bg-sky-50' : '',
                  ].join(' ')}
                >
                  <td className="py-1.5 pr-2 font-mono text-xs">{event.index}</td>
                  <td className="py-1.5 pr-2 whitespace-nowrap text-xs text-slate-500">{timeOf(event.raw)}</td>
                  <td className="py-1.5 pr-2">
                    {summarise(event.raw)}
                    {flags.map((flag, i) => (
                      <div key={i} className={`mt-0.5 text-xs ${flag.severity === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                        {flag.code}: {flag.message}
                      </div>
                    ))}
                  </td>
                  <td className="py-1.5">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-semibold ${
                        event.outcome === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'
                      }`}
                    >
                      {event.outcome}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-4 text-center text-sm text-slate-500">No events match this filter.</p>}
      </div>
    </section>
  )
}

/** Reads a field from a raw event, which could be any shape. */
function field(raw: unknown, key: string): unknown {
  return typeof raw === 'object' && raw !== null && key in raw ? (raw as Record<string, unknown>)[key] : undefined
}

function timeOf(raw: unknown): string {
  const time = field(raw, 'time')
  return typeof time === 'string' && !Number.isNaN(Date.parse(time)) ? formatTime(time) : String(time ?? '—')
}

/** One readable line per raw event, without trusting its shape. */
function summarise(raw: unknown): string {
  const kind = field(raw, 'kind')
  const dino = field(raw, 'dinosaur_id') ?? field(raw, 'id')
  const location = field(raw, 'location')
  switch (kind) {
    case 'dino_added':
      return `Added ${String(field(raw, 'name'))} (${String(field(raw, 'species'))}, #${String(dino)}), ${field(raw, 'herbivore') === true ? 'herbivore' : 'carnivore'}, digests ${String(field(raw, 'digestion_period_in_hours'))}h`
    case 'dino_location_updated':
      return `#${String(dino)} moved to ${String(location)}`
    case 'dino_fed':
      return `#${String(dino)} fed`
    case 'dino_removed':
      return `#${String(dino)} removed`
    case 'maintenance_performed':
      return `Maintenance in ${String(location)}`
    default:
      return JSON.stringify(raw) ?? String(raw)
  }
}