import {
  ROW_COUNT,
  type FeedEvent,
  type Flag,
  type FlagCode,
  type ParseResult,
  type ZoneId,
} from "./types.js";

/** The park this grid shows. Events for any other park are rejected. */
export const EXPECTED_PARK_ID = 1;

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const LOCATION = /^([A-Z])(0|[1-9]\d?)$/;

type Raw = Record<string, unknown>;
type Warn = (code: FlagCode, message: string) => void;

/** Thrown while parsing one event when it can't be applied. Caught and turned into a Flag. */
class Rejection extends Error {
  constructor(
    readonly code: FlagCode,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Checks every raw feed item. Each one ends up either in `events` (applied)
 * or as exactly one "rejected" flag, so nothing is silently dropped:
 * events.length + rejected flags === received.
 */
export function parseFeed(items: unknown[]): ParseResult {
  const events: FeedEvent[] = [];
  const flags: Flag[] = [];

  items.forEach((item, index) => {
    const raw = isObject(item) ? item : undefined;
    const context = {
      kind: typeof raw?.kind === "string" ? raw.kind : undefined,
      dinoId: raw ? peekDinoId(raw) : undefined,
    };
    const warn: Warn = (code, message) =>
      flags.push({ index, severity: "warning", code, message, ...context, raw: item });

    try {
      events.push(parseOne(item, index, warn));
    } catch (err) {
      const code = err instanceof Rejection ? err.code : "PARSER_ERROR";
      const message = err instanceof Error ? err.message : String(err);
      flags.push({ index, severity: "rejected", code, message, ...context, raw: item });
    }
  });

  return { received: items.length, events, flags };
}

function parseOne(item: unknown, index: number, warn: Warn): FeedEvent {
  if (!isObject(item)) {
    throw new Rejection("NOT_AN_OBJECT", `Expected an event object, got ${show(item)}`);
  }

  const { time, at } = readTime(item);
  checkPark(item, warn);
  const base = { index, time, at };

  switch (item.kind) {
    case "dino_added": {
      const dinoId = readDinoId(item, "id", warn);
      const digestionHours = item.digestion_period_in_hours;
      if (
        typeof digestionHours !== "number" ||
        !Number.isFinite(digestionHours) ||
        digestionHours <= 0
      ) {
        throw new Rejection(
          "INVALID_FIELD",
          `"digestion_period_in_hours" must be a positive number, got ${show(digestionHours)}`,
        );
      }
      if (typeof item.herbivore !== "boolean") {
        throw new Rejection(
          "INVALID_FIELD",
          `"herbivore" must be true or false, got ${show(item.herbivore)}`,
        );
      }
      return {
        ...base,
        kind: "dino_added",
        dinoId,
        name: readDetail(item, "name", warn),
        species: readDetail(item, "species", warn),
        digestionHours,
        herbivore: item.herbivore,
      };
    }

    case "dino_removed":
      return { ...base, kind: "dino_removed", dinoId: readDinoId(item, "id", warn) };

    case "dino_location_updated":
      return {
        ...base,
        kind: "dino_location_updated",
        dinoId: readDinoId(item, "dinosaur_id", warn),
        zone: parseZone(item.location),
      };

    case "dino_fed":
      return { ...base, kind: "dino_fed", dinoId: readDinoId(item, "id", warn) };

    case "maintenance_performed":
      return { ...base, kind: "maintenance_performed", zone: parseZone(item.location) };

    default:
      throw new Rejection("UNKNOWN_KIND", `Unknown event kind ${show(item.kind)}`);
  }
}

/** Validates a zone label such as "H11". Exported so the grid code can reuse it. */
export function parseZone(value: unknown): ZoneId {
  if (typeof value !== "string") {
    throw new Rejection("INVALID_LOCATION", `"location" must be a string, got ${show(value)}`);
  }
  const match = LOCATION.exec(value);
  const row = Number(match?.[2]);
  if (!match || !Number.isInteger(row)) {
    throw new Rejection(
      "INVALID_LOCATION",
      `"${value}" is not a zone (expected a column A–Z then a row 0–${ROW_COUNT - 1}, e.g. "H11")`,
    );
  }
  if (row >= ROW_COUNT) {
    throw new Rejection(
      "INVALID_LOCATION",
      `"${value}": row ${row} is outside the grid (rows 0–${ROW_COUNT - 1})`,
    );
  }
  return value;
}

function readTime(raw: Raw): { time: string; at: number } {
  const value = raw.time;
  if (typeof value !== "string" || !ISO_TIME.test(value)) {
    throw new Rejection("INVALID_TIME", `"time" must be an ISO 8601 timestamp, got ${show(value)}`);
  }
  const at = Date.parse(value);
  if (Number.isNaN(at)) {
    throw new Rejection("INVALID_TIME", `"time" is not a real date: ${show(value)}`);
  }
  return { time: value, at };
}

function checkPark(raw: Raw, warn: Warn): void {
  if (!("park_id" in raw)) {
    warn("MISSING_DETAIL", `No "park_id"; assumed park ${EXPECTED_PARK_ID}`);
    return;
  }
  if (raw.park_id !== EXPECTED_PARK_ID) {
    throw new Rejection(
      "WRONG_PARK",
      `"park_id" is ${show(raw.park_id)}, but this grid shows park ${EXPECTED_PARK_ID}`,
    );
  }
}

function readDinoId(raw: Raw, documented: "id" | "dinosaur_id", warn: Warn): number {
  const hasId = "id" in raw;
  const hasDinoId = "dinosaur_id" in raw;
  if (hasId && hasDinoId && raw.id !== raw.dinosaur_id) {
    throw new Rejection(
      "ID_FIELD_MISMATCH",
      `"id" (${show(raw.id)}) and "dinosaur_id" (${show(raw.dinosaur_id)}) disagree`,
    );
  }
  const key = hasDinoId && !hasId ? "dinosaur_id" : hasId && !hasDinoId ? "id" : documented;
  if (key !== documented) {
    warn("UNDOCUMENTED_ID_FIELD", `Uses "${key}"; the NUDLS docs specify "${documented}"`);
  }
  const value = raw[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Rejection("INVALID_FIELD", `"${key}" must be a whole number, got ${show(value)}`);
  }
  return value;
}

/** Name and species are for display only, so a missing one is a warning, not a rejection. */
function readDetail(raw: Raw, key: string, warn: Warn): string {
  const value = raw[key];
  if (typeof value === "string" && value.trim() !== "") return value;
  warn("MISSING_DETAIL", `"${key}" is missing or empty, got ${show(value)}`);
  return "(unknown)";
}

/** Best-effort dinosaur ID, so even a rejected event can say which animal it was about. */
function peekDinoId(raw: Raw): number | undefined {
  for (const key of ["dinosaur_id", "id"]) {
    const value = raw[key];
    if (typeof value === "number" && Number.isInteger(value)) return value;
  }
  return undefined;
}

function isObject(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Readable version of any value, for flag messages. */
function show(value: unknown): string {
  if (value === undefined) return "nothing (field missing)";
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}