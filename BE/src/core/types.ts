/** Grid columns, left to right. */
export const COLUMNS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Rows run 0 to ROW_COUNT - 1. */
export const ROW_COUNT = 16;


export type ZoneId = string;


interface EventBase {
  index: number;
  time: string;
  at: number;
}

export interface DinoAdded extends EventBase {
  kind: "dino_added";
  dinoId: number;
  name: string;
  species: string;
  digestionHours: number;
  herbivore: boolean;
}

export interface DinoRemoved extends EventBase {
  kind: "dino_removed";
  dinoId: number;
}

export interface DinoLocationUpdated extends EventBase {
  kind: "dino_location_updated";
  dinoId: number;
  zone: ZoneId;
}

export interface DinoFed extends EventBase {
  kind: "dino_fed";
  dinoId: number;
}

export interface MaintenancePerformed extends EventBase {
  kind: "maintenance_performed";
  zone: ZoneId;
}

export type FeedEvent =
  | DinoAdded
  | DinoRemoved
  | DinoLocationUpdated
  | DinoFed
  | MaintenancePerformed;

/**
 * rejected: the event could not be applied at all.
 * warning:  the event was applied, but something about it deserves a look.
 */
export type FlagSeverity = "rejected" | "warning";

export type FlagCode =
  | "NOT_AN_OBJECT"
  | "UNKNOWN_KIND"
  | "INVALID_FIELD"
  | "INVALID_TIME"
  | "INVALID_LOCATION"
  | "WRONG_PARK"
  | "ID_FIELD_MISMATCH"
  | "UNDOCUMENTED_ID_FIELD"
  | "MISSING_DETAIL"
  | "PARSER_ERROR"
  | "UNKNOWN_DINO"
  | "DUPLICATE_ADD"
  | "EVENT_AFTER_REMOVAL";

export interface Flag {
  /** Which raw event this is about (its position in the feed). */
  index: number;
  severity: FlagSeverity;
  code: FlagCode;
  message: string;
  /** The event's kind, if it had a readable one. */
  kind?: string;
  /** The dinosaur it refers to, if one could be read, even from a rejected event. */
  dinoId?: number;
  /** The event exactly as received. */
  raw: unknown;
}

export interface ParseResult {
  received: number;
  events: FeedEvent[];
  flags: Flag[];
}