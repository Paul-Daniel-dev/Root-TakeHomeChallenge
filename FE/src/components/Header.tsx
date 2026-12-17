import type { GridState } from '../api/useGrid'
import { formatTime } from '../utils/format'

interface HeaderProps {
  state: GridState
  onRefresh: () => void
}

export function Header({ state, onRefresh }: HeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1>
          <img src="/dinoparks-logo.png" alt="DinoParks" className="h-10 w-auto" />
        </h1>
        <p className="text-sm text-slate-500">Zone safety, from the NUDLS feed</p>
      </div>

      <div className="flex items-center gap-3 text-sm">
        {state.status === 'loading' && <span className="text-slate-500">Loading…</span>}

        {state.status === 'ready' && (
          <>
            {state.data.simulatedTime && (
              <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                Simulated time
              </span>
            )}
            <span>
              As at <strong>{formatTime(state.data.asOf)}</strong>
            </span>
          </>
        )}

        {state.status === 'error' && (
          <span className="text-slate-500">Last attempt {formatTime(state.at)}</span>
        )}

        <button
          type="button"
          onClick={onRefresh}
          className="rounded border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50"
        >
          Refresh
        </button>
      </div>
    </header>
  )
}