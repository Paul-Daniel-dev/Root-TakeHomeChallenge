import type { ReactNode } from 'react'
import type { Occupant, ZoneResult } from '../api/types'
import { formatTime } from '../utils/format'
import { WrenchIcon } from './WrenchIcon'
import { SAFETY_STYLE } from './safety'

const STATE_STYLE: Record<Occupant['state'], string> = {
  hungry: 'bg-red-100 text-red-800',
  digesting: 'bg-green-100 text-green-800',
  harmless: 'bg-slate-100 text-slate-700',
  unknown: 'bg-amber-100 text-amber-800',
}

interface ZonePanelProps {
  zoneId: string | null
  /** null when there is no grid (loading or feed unavailable). */
  zone: ZoneResult | null
  onShowEvent: (index: number) => void
}

export function ZonePanel({ zoneId, zone, onShowEvent }: ZonePanelProps) {
  if (!zoneId) {
    return (
      <Panel>
        <p className="text-sm text-slate-500">Select a zone on the grid to see why it has its colour.</p>
      </Panel>
    )
  }

  if (!zone) {
    return (
      <Panel title={`Zone ${zoneId}`}>
        <p className="text-sm text-slate-500">There is no feed data to explain this zone right now.</p>
      </Panel>
    )
  }

  const style = SAFETY_STYLE[zone.safety]

  return (
    <Panel title={`Zone ${zone.zone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-2 rounded border px-2 py-0.5 text-sm font-semibold ${style.cell} ${zone.safety === 'unknown' ? 'text-slate-700' : 'text-white'}`}>
          {style.label}
        </span>
        {zone.needsMaintenance && (
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-sm">
            <WrenchIcon className="h-4 w-4" /> Needs maintenance
          </span>
        )}
      </div>

        {zone.localSafety === 'safe' && zone.safety === 'unknown' && (
        <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Nothing the feed places in this zone is dangerous. But a dangerous animal somewhere in the park cannot be
          located, so it could be here. See the red alert at the top of the page.
        </p>
        )}

      <Section title="Why this colour">
        <ul className="list-disc space-y-1 pl-5">
          {zone.safetyReasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </Section>

      {zone.occupants.length > 0 && (
        <Section title="Animals here">
          <ul className="space-y-2">
            {zone.occupants.map((o) => (
              <li key={o.dinoId} className="flex flex-wrap items-center gap-2">
                <strong>{o.name}</strong>
                <span className="text-slate-500">
                  {o.species} · {o.diet} · #{o.dinoId}
                </span>
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[o.state]}`}>{o.state}</span>
                {o.digestingUntil && <span className="text-slate-500">until {formatTime(o.digestingUntil)}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Maintenance">
        <p>{zone.maintenanceReason}</p>
      </Section>

      {zone.nextChangeAt && (
        <Section title="Next change">
          <p>{formatTime(zone.nextChangeAt)}, unless the feed reports something new before then.</p>
        </Section>
      )}

      <Section title="Based on feed events">
        {zone.eventIndexes.length === 0 ? (
          <p className="text-slate-500">None: nothing in the feed mentions this zone.</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {zone.eventIndexes.map((index) => (
              <button
                key={index}
                type="button"
                onClick={() => onShowEvent(index)}
                className="rounded border border-slate-300 px-2 py-0.5 font-mono text-xs hover:bg-slate-100"
              >
                #{index}
              </button>
            ))}
          </div>
        )}
      </Section>
    </Panel>
  )
}

function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4 text-sm">
      <h3 className="mb-1 font-semibold text-slate-700">{title}</h3>
      {children}
    </div>
  )
}