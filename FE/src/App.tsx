import { useState } from 'react'
import { useGrid } from './api/useGrid'
import { Alerts, FeedError } from './components/Alerts'
import { FeedPanel } from './components/FeedPanel'
import { Grid } from './components/Grid'
import { Header } from './components/Header'
import { ZonePanel } from './components/ZonePanel'

export default function App() {
  const { state, refresh } = useGrid()
  const [selected, setSelected] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<number | null>(null)

  const data = state.status === 'ready' ? state.data : null
  const zone = (selected && data?.zones.find((z) => z.zone === selected)) || null

  const selectZone = (id: string) => {
    setSelected(id)
    setHighlighted(null)
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-800">
      <div className="mx-auto max-w-6xl space-y-4 p-6">
        <Header state={state} onRefresh={refresh} />

        {state.status === 'error' && <FeedError message={state.message} />}
        {data && <Alerts alerts={data.alerts} />}

        <section className="rounded-lg bg-white p-4 shadow-sm">
          <Grid zones={data?.zones ?? null} selected={selected} onSelect={selectZone} />
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <ZonePanel zoneId={selected} zone={zone} onShowEvent={setHighlighted} />
          {data && <FeedPanel data={data} zoneEvents={zone?.eventIndexes ?? null} highlighted={highlighted} />}
        </div>
      </div>
    </main>
  )
}