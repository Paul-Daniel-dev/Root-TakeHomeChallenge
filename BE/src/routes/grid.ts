import { Router } from "express";
import { buildReport } from "../core/report.js";
import { fetchFeed, NUDLS_FEED_URL } from "../nudls.js";

export const gridRouter = Router();

/**
 * GET /api/grid          the grid right now
 * GET /api/grid?at=...   the same feed evaluated at another time, for checking
 *                        (e.g. "does H11 turn red when Nina's digestion ends?")
 */
gridRouter.get("/", async (req, res) => {
  res.set("Cache-Control", "no-store");

  const at = req.query.at;
  let atTime: number | null = null;
  if (at !== undefined) {
    atTime = typeof at === "string" ? Date.parse(at) : Number.NaN;
    if (Number.isNaN(atTime)) {
      res.status(400).json({
        error: "Invalid 'at' parameter",
        message: "Use an ISO 8601 time, for example ?at=2026-12-19T10:00:00Z",
      });
      return;
    }
  }

  const feed = await fetchFeed();
  if (!feed.ok) {
    res.status(502).json({
      error: "Feed unavailable",
      message: `${feed.error}. No zone can be shown as safe without the feed.`,
      source: NUDLS_FEED_URL,
      fetchedAt: feed.fetchedAt,
    });
    return;
  }

  // "now" is taken after the fetch, so it is never earlier than the data
  const now = atTime ?? Date.now();
  res.json({
    ...buildReport(feed.items, now),
    feed: { source: NUDLS_FEED_URL, fetchedAt: feed.fetchedAt },
    simulatedTime: atTime !== null,
  });
});