export const NUDLS_FEED_URL =
  process.env.NUDLS_FEED_URL ?? "https://dinoparks.herokuapp.com/nudls/feed";

const TIMEOUT_MS = 10_000;

export type FeedFetch =
  | { ok: true; items: unknown[]; fetchedAt: string }
  | { ok: false; error: string; fetchedAt: string };

/**
 * Fetches the NUDLS feed. Never throws: every failure comes back as { ok: false, error }
 * so the caller has to decide what to show, instead of an exception slipping past.
 */
export async function fetchFeed(url: string = NUDLS_FEED_URL): Promise<FeedFetch> {
  const fetchedAt = new Date().toISOString();
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, error: `NUDLS responded with HTTP ${response.status}`, fetchedAt };
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { ok: false, error: "NUDLS responded, but not with valid JSON", fetchedAt };
    }

    if (!Array.isArray(body)) {
      const got = body === null ? "null" : typeof body;
      return { ok: false, error: `Expected a JSON array of events, got ${got}`, fetchedAt };
    }
    return { ok: true, items: body, fetchedAt };
  } catch (err) {
    const error =
      err instanceof Error && err.name === "TimeoutError"
        ? `NUDLS did not respond within ${TIMEOUT_MS / 1000} seconds`
        : `Could not reach NUDLS: ${err instanceof Error ? err.message : String(err)}`;
    return { ok: false, error, fetchedAt };
  }
}