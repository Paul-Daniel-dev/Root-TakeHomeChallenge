export type Safety = 'safe' | 'unsafe' | 'unknown'

export interface EventRef {
  index: number
  time: string
  at: number
}

export interface Occupant {
  dinoId: number
  name: string
  species: string
  diet: 'carnivore' | 'herbivore' | 'unknown'
  state: 'hungry' | 'digesting' | 'harmless' | 'unknown'
  lastFed: EventRef | null
  digestingUntil: string | null
  reason: string
}

export interface ZoneResult {
  zone: string
  safety: Safety
  localSafety: Safety
  safetyReasons: string[]
  needsMaintenance: boolean
  maintenanceReason: string
  occupants: Occupant[]
  lastMaintenance: EventRef | null
  nextChangeAt: string | null
  eventIndexes: number[]
}

export interface Alert {
  severity: 'danger' | 'caution'
  message: string
  dinoId?: number
  eventIndexes: number[]
}

export interface Flag {
  index: number
  severity: 'rejected' | 'warning'
  code: string
  message: string
  kind?: string
  dinoId?: number
  raw: unknown
}

export interface FeedEventRow {
  index: number
  outcome: 'applied' | 'rejected'
  flagCodes: string[]
  raw: unknown
}

export interface GridResponse {
  asOf: string
  counts: { received: number; applied: number; rejected: number; warnings: number }
  zones: ZoneResult[]
  alerts: Alert[]
  flags: Flag[]
  events: FeedEventRow[]
  feed: { source: string; fetchedAt: string }
  simulatedTime: boolean
}

export interface ApiError {
  error: string
  message: string
}