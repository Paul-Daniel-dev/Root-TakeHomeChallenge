import type { Alert } from '../api/types'

const STYLE: Record<Alert['severity'], string> = {
  danger: 'border-red-300 bg-red-50 text-red-900',
  caution: 'border-amber-300 bg-amber-50 text-amber-900',
}

export function Alerts({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null
  return (
    <ul className="space-y-2">
      {alerts.map((alert, i) => (
        <li key={i} role={alert.severity === 'danger' ? 'alert' : undefined} className={`rounded border px-4 py-3 text-sm ${STYLE[alert.severity]}`}>
          <strong className="mr-2 uppercase">{alert.severity}</strong>
          {alert.message}
        </li>
      ))}
    </ul>
  )
}

/** Shown instead of the alerts when there is no grid at all. */
export function FeedError({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
      <strong className="mr-2 uppercase">Feed unavailable</strong>
      {message} Every zone is shown as unknown until the feed can be read again.
    </div>
  )
}