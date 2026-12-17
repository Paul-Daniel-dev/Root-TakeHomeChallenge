/** A timestamp in the viewer's own time zone, e.g. "20 Dec 2026, 17:54:05". */
export function formatTime(value: string | number): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  })
}