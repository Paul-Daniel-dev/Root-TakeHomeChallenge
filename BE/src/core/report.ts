import { evaluate, type GridResult } from "./evaluate.js";
import { parseFeed } from "./parse.js";
import { replay } from "./replay.js";
import type { FlagCode } from "./types.js";

/** One raw feed event and what happened to it. */
export interface FeedEventRow {
  index: number;
  outcome: "applied" | "rejected";
  /** Codes of every flag (rejection or warning) raised about this event. */
  flagCodes: FlagCode[];
  /** The event exactly as NUDLS sent it. */
  raw: unknown;
}

/** Everything the UI needs: the grid, plus the exact feed it was built from. */
export interface GridReport extends GridResult {
  events: FeedEventRow[];
}

/**
 * The whole pipeline: parse, replay, evaluate at `now`.
 * The raw events go into the same response, so every "#n" in an explanation
 * points at the exact feed that produced this grid, not a later fetch.
 */
export function buildReport(items: unknown[], now: number): GridReport {
  const result = evaluate(replay(parseFeed(items), items), now);

  const events = items.map(
    (raw, index): FeedEventRow => ({ index, outcome: "applied", flagCodes: [], raw }),
  );
  for (const flag of result.flags) {
    const row = events[flag.index];
    if (!row) continue;
    row.flagCodes.push(flag.code);
    if (flag.severity === "rejected") row.outcome = "rejected";
  }

  return { ...result, events };
}