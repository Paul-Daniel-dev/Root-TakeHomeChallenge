import type { DinoState, EventRef, ReplayResult } from "./replay.js";
import { COLUMNS, ROW_COUNT, type Flag, type ZoneId } from "./types.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const MAINTENANCE_INTERVAL_DAYS = 30;

/**
 * safe:    every animal in the zone is harmless right now, and every carnivore in the park is accounted for.
 * unsafe:  a hungry carnivore is in the zone.
 * unknown: the feed can't support "safe" (unknown animal in the zone, or a dangerous animal we can't locate).
 */
export type Safety = "safe" | "unsafe" | "unknown";

export interface Occupant {
  dinoId: number;
  name: string;
  species: string;
  diet: "carnivore" | "herbivore" | "unknown";
  state: "hungry" | "digesting" | "harmless" | "unknown";
  lastFed: EventRef | null;
  digestingUntil: string | null;
  reason: string;
}

export interface ZoneResult {
  zone: ZoneId;
  safety: Safety;
  localSafety: Safety;
  safetyReasons: string[];
  needsMaintenance: boolean;
  maintenanceReason: string;
  occupants: Occupant[];
  lastMaintenance: EventRef | null;
  nextChangeAt: string | null;
  eventIndexes: number[];
}

export interface Alert {
  severity: "danger" | "caution";
  message: string;
  dinoId?: number;
  eventIndexes: number[];
}

/** A dangerous animal we can't place: it stops every zone from being confirmed safe. */
interface Hazard {
  summary: string;
  alert: Alert;
}

export interface GridResult {
  asOf: string;
  counts: { received: number; applied: number; rejected: number; warnings: number };
  zones: ZoneResult[];
  alerts: Alert[];
  flags: Flag[];
}

/**
 * Decides every zone's safety and maintenance at the moment `now`.
 */
export function evaluate(result: ReplayResult, now: number): GridResult {
  const alerts: Alert[] = [];

  // Every event must be applied or rejected
  const rejected = result.flags.filter((f) => f.severity === "rejected").length;
  const warnings = result.flags.length - rejected;
  if (result.appliedIndexes.length + rejected !== result.received) {
    alerts.push({
      severity: "danger",
      message: `Accounting mismatch: ${result.received} events received, but ${result.appliedIndexes.length} applied + ${rejected} rejected. The grid cannot be trusted.`,
      eventIndexes: [],
    });
  }

  // Animals in the park, and their state right now
  const inPark = result.dinos.filter((d) => d.removedBy === null);
  const states = new Map(inPark.map((d) => [d.id, describeDino(d, now)]));

  // Park-wide hazards: dangerous animals we can't place on the grid
  const hazards: Hazard[] = [];
  for (const dino of inPark) {
    if (dino.location.status === "in_zone") continue;
    const occupant = states.get(dino.id)!;
    const where =
      dino.location.status === "unknown"
        ? `its last location update (event #${dino.location.becauseOfEvent}) was rejected: ${dino.location.message}`
        : "no location has been reported since it was added";
    const lastZone = lastValidZone(result, dino.id);
    const lastSeen = lastZone ? ` Last valid zone: ${lastZone.zone} (event #${lastZone.index}).` : "";
    const indexes = dino.location.status === "unknown" ? [dino.location.becauseOfEvent] : [];

    if (occupant.state === "hungry" || occupant.state === "unknown") {
      hazards.push({
        summary: `${label(occupant)} is unaccounted for (${occupant.state === "hungry" ? "hungry carnivore" : "unknown diet"}); see alerts`,
        alert: {
          severity: "danger",
          message: `${label(occupant)} cannot be located: ${where}. ${capitalize(occupant.reason)}.${lastSeen} No zone can be confirmed safe while it is unaccounted for.`,
          dinoId: dino.id,
          eventIndexes: indexes,
        },
      });
    } else {
      alerts.push({
        severity: "caution",
        message: `${label(occupant)} cannot be located: ${where}. ${capitalize(occupant.reason)}.${lastSeen}`,
        dinoId: dino.id,
        eventIndexes: indexes,
      });
    }
  }
  alerts.unshift(...hazards.map((h) => h.alert));

  // Every zone on the grid
  const zones: ZoneResult[] = [];
  for (let row = 0; row < ROW_COUNT; row++) {
    for (const column of COLUMNS) {
      const zone = `${column}${row}`;
      zones.push(evaluateZone(zone, result, inPark, states, hazards, now));
    }
  }

  return {
    asOf: new Date(now).toISOString(),
    counts: { received: result.received, applied: result.appliedIndexes.length, rejected, warnings },
    zones,
    alerts,
    flags: result.flags,
  };
}

function evaluateZone(
  zone: ZoneId,
  result: ReplayResult,
  inPark: DinoState[],
  states: Map<number, Occupant>,
  hazards: Hazard[],
  now: number,
): ZoneResult {
  const history = result.zones.get(zone);
  const residents = inPark.filter((d) => d.location.status === "in_zone" && d.location.zone === zone);
  const occupants = residents.map((d) => states.get(d.id)!);
  const indexes = new Set<number>();

  // Safety from this zone's own occupants
  let localSafety: Safety = "safe";
  const safetyReasons: string[] = [];
  if (occupants.length === 0) safetyReasons.push("No animals are recorded in this zone");

  for (const dino of residents) {
    const occupant = states.get(dino.id)!;
    safetyReasons.push(`${label(occupant)}: ${occupant.reason}`);
    if (dino.location.status === "in_zone") indexes.add(dino.location.since.index);
    if (dino.profile) indexes.add(dino.profile.addedBy.index);
    if (occupant.lastFed) indexes.add(occupant.lastFed.index);

    if (occupant.state === "hungry") localSafety = "unsafe";
    else if (occupant.state === "unknown" && localSafety === "safe") localSafety = "unknown";
  }

  // Park-wide hazards can only make a zone less safe.
  let safety = localSafety;
  if (localSafety === "safe" && hazards.length > 0) {
    safety = "unknown";
    for (const hazard of hazards) {
      safetyReasons.push(`Cannot confirm safe: ${hazard.summary}`);
      hazard.alert.eventIndexes.forEach((i) => indexes.add(i));
    }
  }

  // Maintenance
  const arrivals = (history?.arrivals ?? []).filter((a) => a.ref.at <= now);
  const done = (history?.maintenance ?? []).filter((m) => m.at <= now);
  const lastMaintenance = done.at(-1) ?? null;
  arrivals.forEach((a) => indexes.add(a.ref.index));
  if (lastMaintenance) indexes.add(lastMaintenance.index);

  let needsMaintenance = false;
  let maintenanceReason: string;
  let maintenanceDueAt: number | null = null;

  if (arrivals.length === 0) {
    maintenanceReason = "No animal activity has been recorded in this zone, so no maintenance is required";
  } else {
    const activity = `Animal activity recorded (${arrivals.map((a) => `#${a.ref.index}`).join(", ")})`;
    if (!lastMaintenance) {
      needsMaintenance = true;
      maintenanceReason = `${activity}, and no maintenance has ever been recorded`;
    } else {
      maintenanceDueAt = lastMaintenance.at + MAINTENANCE_INTERVAL_DAYS * DAY_MS;
      const daysSince = Math.floor((now - lastMaintenance.at) / DAY_MS);
      needsMaintenance = now >= maintenanceDueAt;
      maintenanceReason = needsMaintenance
        ? `${activity}; last maintained ${daysSince} days ago (event #${lastMaintenance.index}), which is ${MAINTENANCE_INTERVAL_DAYS} or more`
        : `${activity}; last maintained ${daysSince} days ago (event #${lastMaintenance.index}), due ${new Date(maintenanceDueAt).toISOString()}`;
    }
  }

  // When will this zone change on its own?
  const upcoming = [
    ...occupants.map((o) => (o.digestingUntil ? Date.parse(o.digestingUntil) : null)),
    needsMaintenance ? null : maintenanceDueAt,
  ].filter((t): t is number => t !== null && t > now);
  const nextChangeAt = upcoming.length ? new Date(Math.min(...upcoming)).toISOString() : null;

  return {
    zone,
    safety,
    localSafety,
    safetyReasons,
    needsMaintenance,
    maintenanceReason,
    occupants,
    lastMaintenance,
    nextChangeAt,
    eventIndexes: [...indexes].sort((a, b) => a - b),
  };
}

/** Works out whether one animal is dangerous at `now`, and says why. */
function describeDino(dino: DinoState, now: number): Occupant {
  const base = { dinoId: dino.id, lastFed: dino.lastFed, digestingUntil: null };

  if (!dino.profile) {
    return {
      ...base,
      name: "(unidentified)",
      species: "(unknown)",
      diet: "unknown",
      state: "unknown",
      reason: `never validly added, so its diet is unknown (first seen in event #${dino.firstSeen.index})`,
    };
  }

  const { name, species, herbivore, digestionHours } = dino.profile;
  const who = { ...base, name, species };

  if (herbivore) {
    return { ...who, diet: "herbivore", state: "harmless", reason: `herbivore (event #${dino.profile.addedBy.index})` };
  }

  if (!dino.lastFed) {
    return { ...who, diet: "carnivore", state: "hungry", reason: "carnivore with no recorded feeding, so treated as hungry" };
  }

  const fed = dino.lastFed;
  const until = fed.at + digestionHours * HOUR_MS;
  // A feeding later than `now` (clock difference) doesn't count yet.
  if (fed.at <= now && now < until) {
    return {
      ...who,
      diet: "carnivore",
      state: "digesting",
      digestingUntil: new Date(until).toISOString(),
      reason: `carnivore, fed ${fed.time} (event #${fed.index}), digesting for ${digestionHours}h until ${new Date(until).toISOString()}`,
    };
  }
  return {
    ...who,
    diet: "carnivore",
    state: "hungry",
    reason: `carnivore, fed ${fed.time} (event #${fed.index}); its ${digestionHours}h digestion ended ${new Date(until).toISOString()}`,
  };
}

/** The most recent zone this dinosaur validly moved into, for alerts. */
function lastValidZone(result: ReplayResult, dinoId: number): { zone: ZoneId; index: number } | null {
  let best: { zone: ZoneId; index: number; at: number } | null = null;
  for (const history of result.zones.values()) {
    for (const arrival of history.arrivals) {
      if (arrival.dinoId === dinoId && (!best || arrival.ref.at >= best.at)) {
        best = { zone: history.zone, index: arrival.ref.index, at: arrival.ref.at };
      }
    }
  }
  return best && { zone: best.zone, index: best.index };
}

function label(o: Occupant): string {
  return `${o.name} (${o.species}, #${o.dinoId})`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}