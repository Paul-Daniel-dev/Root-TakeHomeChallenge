import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, GridResponse } from './types'

/** How often to re-check the feed. */
const REFRESH_MS = 30_000
const MAX_TIMER_MS = 2_147_000_000

export type GridState =
  | { status: 'loading' }
  | { status: 'ready'; data: GridResponse }
  | { status: 'error'; message: string; at: number }

/**
 * Loads /api/grid, then keeps it current: every 30 seconds, and also exactly
 * when the next zone is due to change (e.g. when a carnivore's digestion ends).
 *
 * On any failure the state becomes 'error' and the old grid is dropped, so a
 * stale grid is never shown as if it were current.
 */
export function useGrid(): { state: GridState; refresh: () => void } {
  const [state, setState] = useState<GridState>({ status: 'loading' })
  const inFlight = useRef(false)

  const load = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      // ?at=... on the page is passed through, for checking another time
      const at = new URLSearchParams(window.location.search).get('at')
      const url = at ? `/api/grid?at=${encodeURIComponent(at)}` : '/api/grid'
      const response = await fetch(url, { cache: 'no-store' })
      const body: unknown = await response.json().catch(() => null)

      if (!response.ok) {
        const error = body as Partial<ApiError> | null
        setState({
          status: 'error',
          message: error?.message ?? `The server responded with HTTP ${response.status}`,
          at: Date.now(),
        })
      } else if (!isGridResponse(body)) {
        setState({ status: 'error', message: 'The server sent a response this page does not recognise', at: Date.now() })
      } else {
        setState({ status: 'ready', data: body })
      }
    } catch (err) {
      setState({
        status: 'error',
        message: `Could not reach the server: ${err instanceof Error ? err.message : String(err)}`,
        at: Date.now(),
      })
    } finally {
      inFlight.current = false
    }
  }, [])

  // Load once, then every REFRESH_MS
  useEffect(() => {
    void load()
    const timer = setInterval(() => void load(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])

  // Also reload the moment the next zone is due to change, rather than up to 30s late
  const nextChange = state.status === 'ready' && !state.data.simulatedTime ? earliestChange(state.data) : null
  useEffect(() => {
    if (nextChange === null) return
    const delay = Math.min(Math.max(nextChange - Date.now() + 1000, 0), MAX_TIMER_MS)
    const timer = setTimeout(() => void load(), delay)
    return () => clearTimeout(timer)
  }, [nextChange, load])

  return { state, refresh: () => void load() }
}

function earliestChange(data: GridResponse): number | null {
  const times = data.zones
    .map((z) => (z.nextChangeAt ? Date.parse(z.nextChangeAt) : Number.NaN))
    .filter((t) => !Number.isNaN(t))
  return times.length ? Math.min(...times) : null
}

/** A light check that the body really is a grid, so a surprise response can't crash the page. */
function isGridResponse(body: unknown): body is GridResponse {
  return (
    typeof body === 'object' &&
    body !== null &&
    'zones' in body &&
    Array.isArray(body.zones) &&
    'alerts' in body &&
    Array.isArray(body.alerts) &&
    'counts' in body
  )
}