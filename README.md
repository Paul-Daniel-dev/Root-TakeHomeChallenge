# Root-TakeHomeChallenge

A web app that shows park staff which of DinoPark's 416 zones are safe to enter right now, and which need maintenance. It is built from the NUDLS event feed, and every colour on the grid can be traced back to the feed events that caused it.

The guiding rule: **a zone is only shown as safe when the data supports it.** When the feed is incomplete or contradictory, the app says so instead of guessing.

---

## Quick start

Requires **Node.js 20.19 or newer** (developed on Node 26).

```bash
npm install
npm run build
npm start
```

Open **http://localhost:3001**.


### Development mode

Run the backend and frontend in two terminals, from the repo root:

```bash
npm run dev:be    # API on http://localhost:3001, restarts on save
npm run dev:fe    # UI on http://localhost:5173, calls to /api are proxied to the BE
```

## What you'll see

- **The grid:** 26 columns (A–Z) by 16 rows (0–15).
  - 🟢 **Safe** (`#51B687`): nothing dangerous is in the zone, and every dangerous animal in the park is accounted for.
  - 🔴 **Unsafe**: a hungry carnivore is in the zone.
  - ⚪ **Cannot confirm safe**: the feed can't support "safe" (see the safety rules below).
  - ⚙️ **Gear**: the zone needs maintenance.
- **Alerts** at the top for animals that can't be located.
- **Zone panel:** click any zone to see why it has its colour and gear, which animals are in it, when it will next change, and the feed events it depends on.
- **Feed panel:** every event NUDLS sent, in order, marked *applied* or *rejected*, with the reason for every rejection and warning. Clicking an event number in the zone panel jumps to it.
- **Reconciliation line:** `30 received = 25 applied + 5 rejected · 6 warnings`. This proves no event was silently dropped.

The grid refreshes every 30 seconds, and also at the exact moment the next zone is due to change (for example, when a carnivore's digestion ends).

### Checking another point in time

Add `?at=` to the page URL to evaluate the current feed at a different time:

```
http://localhost:3001/?at=2026-12-22T16:00:00Z
```

A **Simulated time** badge shows whenever this is in use. It's useful for confirming that a zone turns red exactly when a carnivore's digestion ends.

---

## How it works

NUDLS doesn't report the state of the park. It reports a **history of events**: dinosaurs added, moved, fed and removed, and zones maintained. The current state has to be worked out by replaying that history. The backend does this in three pure steps, with no network access and no clock inside them:

```
NUDLS feed ──► parse ──► replay ──► evaluate(now) ──► /api/grid ──► React UI
              check      play back   decide each
              every      events in   zone's colour
              event      time order  and gear
```

| Step | File | What it does |
|---|---|---|
| **Parse** | `BE/src/core/parse.ts` | Validates every raw event. Each one becomes either a typed event or a *rejected* flag with a reason. Oddities that don't stop an event from being used become *warnings*. |
| **Replay** | `BE/src/core/replay.ts` | Sorts events by time and builds each dinosaur's state (diet, location, last feeding, removed or not) and each zone's history (arrivals, maintenance). |
| **Evaluate** | `BE/src/core/evaluate.ts` | Decides, at a given `now`, each zone's safety and maintenance, and writes down the reasons and the event numbers behind them. |
| **Report** | `BE/src/core/report.ts` | Runs the three steps and attaches every raw event with its outcome. |

`now` is passed in as a parameter instead of being read from the clock, so the same feed and time always give the same answer. That's what makes the logic testable.

### Events are identified by position

The feed has no event IDs, so each event is identified by its position in the feed (`#0`, `#1`, …). The API returns the raw events **in the same response** as the grid. Every `#n` in an explanation therefore points at the exact feed that produced it, not at a later fetch that might differ.

---

## Safety rules

**Each animal, at time `now`:**

| Animal | State |
|---|---|
| Herbivore | Harmless |
| Carnivore, last fed at *F*, digestion period *H* hours | **Digesting** while *F* ≤ now < *F* + *H*, otherwise **hungry** |
| Carnivore never fed | **Hungry** |
| Animal mentioned in the feed but never validly added | **Unknown**: its diet can't be known |

**Each zone (the worst case wins):**

1. Any hungry carnivore in the zone → 🔴 **unsafe**
2. Any animal of unknown diet in the zone → ⚪ **cannot confirm safe**
3. Otherwise → 🟢 **safe**, **unless** a hungry or unidentified animal somewhere in the park can't be located. It could be in this zone, so the zone is ⚪ **cannot confirm safe**.

Park-wide problems can only make a zone *less* safe, never more. A red zone stays red.

The API returns each zone's `localSafety` (what its own animals say) alongside the displayed `safety`. The zone panel uses it to explain "nothing here is dangerous, but an animal that can't be located could be here."

## Maintenance rules

The brief says: *"Each zone needs maintenance every 30 days if there has been activity in that zone."* The app applies this as:

A zone needs maintenance when **a dinosaur has ever validly moved into it**, and it has **never been maintained**, or was **last maintained 30 or more days ago**.

---

## Assumptions and decisions

The brief and the NUDLS documentation leave some things open, and the live feed contains data that doesn't match the documentation. Each case below was handled deliberately, and the guiding principle is the same throughout: **when in doubt, never show a zone as safer than the data supports, and never drop anything silently.**

### Handling the data

| Situation | Decision | Reason |
|---|---|---|
| A location outside the grid, e.g. `V16`, `A16`, `Z16` (rows run 0–15) | The event is **rejected**, and the dinosaur's location becomes **unknown**. It is *not* left in its previous zone. | Leaving it in its old zone would be confidently wrong. A rejected move tells us the animal is no longer where we last saw it. |
| Malformed locations, e.g. `h11`, `H05` | Rejected, not corrected | Silently "fixing" data is a form of silent failure. |
| A hungry carnivore whose location is unknown | A **danger** alert, and no zone is shown as safe | It could be in any zone. |
| A harmless or digesting animal whose location is unknown | A **caution** alert only | It can't make a zone unsafe right now. |
| `dino_fed` and `dino_removed` use `dinosaur_id` in the feed, but the docs say `id` | Either field is accepted. A **warning** is recorded when it isn't the documented one, and the event is **rejected** if both are present and disagree. | Works with the feed as it really is, while keeping the mismatch visible. |
| Events with the same timestamp (e.g. a dinosaur added and moved at the same instant) | Sorted by time, then by kind (added → moved → fed → maintenance → removed), then by feed position | The feed is newest first. Simply reversing it would replay a move before the dinosaur was added. |
| A missing or invalid `herbivore` flag or digestion period | The `dino_added` event is **rejected** | Guessing either could paint a hungry carnivore's zone green. |
| A missing `name` or `species` | A warning only. The value is shown as "(unknown)". | They're for display and don't affect safety. |
| `herbivore: false` on a Stegosaurus | The flag is trusted as sent | It's the cautious reading. The feed is the source of truth, not the species name. |
| An event for a dinosaur that was never added | The dinosaur is tracked with an **unknown diet**, plus a warning | It could be a carnivore. |
| An event for a dinosaur after it was removed | The dinosaur is treated as **back in the park**, plus a warning | Ignoring it could hide a carnivore. |
| A second `dino_added` for a dinosaur already in the park | **Rejected**. The first one stands. | Counts towards the reconciliation like any other rejection. |
| `park_id` other than 1 | Rejected. A missing `park_id` is a warning and is assumed to be park 1. | Another park's events must not affect this grid. |
| A feeding timestamped later than `now` | Doesn't count yet | Clock differences must not make a carnivore look fed early. |

### Maintenance

| Question | Decision | Alternative considered |
|---|---|---|
| What counts as "activity"? | A dinosaur moving into the zone | Maintenance doesn't count (otherwise maintaining a zone would make it need maintenance). Feedings don't say where they happened. |
| A zone with activity that has never been maintained | Due **immediately** | Counting 30 days from the first activity. Rejected because, for safety, an unchecked zone is better checked early than late. |
| Exactly 30 days since maintenance | Due | |

### Reliability

| Situation | Decision |
|---|---|
| NUDLS is down, times out (10 s), returns an error, invalid JSON, or something other than a list | The API returns **502** with a reason. The UI shows **Feed unavailable** and an all-white grid. |
| A refresh fails after a successful one | The old grid is **cleared**, not kept. A stale grid is never shown as if it were current. |
| Caching | `/api/grid` is sent with `Cache-Control: no-store`. |
| An unexpected error while building the grid | Caught and returned as JSON. One bad event can never crash the response. |

## How to verify a zone yourself

Every result can be checked by hand from the feed panel. Using **H11** as an example:

1. **Click H11.** The zone panel lists the events it depends on, for example `#0 #1 #5 #18 #27`.
2. **Find the animals.** `#5` is Nina (dinosaur 1039) moving to H11. Check the feed panel for any later move of 1039. There isn't one, so she is still in H11.
3. **Find her diet.** `#27` adds Nina: a Velociraptor, `herbivore: false`, digestion period **72 hours**.
4. **Find her last feeding.** `#0` is the most recent `dino_fed` for 1039. Add 72 hours to its time. If that's later than the "As at" time in the header, she's digesting, and H11 on its own is safe.
5. **Check park-wide alerts.** `#1` moves McGroggity (1032, a T. rex) to `V16`, which isn't a zone, and his digestion has ended. A hungry T. rex can't be located, so H11 is shown as **cannot confirm safe** rather than safe.
6. **Check maintenance.** `#18` is H11's most recent maintenance. If it was less than 30 days before the "As at" time, no gear is shown, and the zone panel gives the date it becomes due.
7. **Check the transition.** Add `?at=` with a time just after Nina's digestion ends. H11 should turn **red**.

The same reasoning is written out in the zone panel ("Why this colour", "Maintenance") and in the API response (`safetyReasons`, `maintenanceReason`, `eventIndexes`).

---

## Project structure

```
├─ BE/                          Express + TypeScript
│  ├─ src/
│  │  ├─ core/                  Pure logic: no network, no clock
│  │  │  ├─ types.ts            Event and flag types
│  │  │  ├─ parse.ts            Validate raw events
│  │  │  ├─ replay.ts           Play events back in order
│  │  │  ├─ evaluate.ts         Safety and maintenance at a given time
│  │  │  └─ report.ts           The whole pipeline + raw events
│  │  ├─ routes/grid.ts         GET /api/grid
│  │  ├─ nudls.ts               Fetches the feed; never throws
│  │  └─ server.ts              Express app; serves the built FE
│  └─ tests/
│     ├─ core/                  Tests for each core step
│     └─ fixtures/test-data.json  A captured NUDLS response
└─ FE/                          React + Vite + Tailwind
   └─ src/
      ├─ api/                   API types and the useGrid hook
      ├─ components/            Grid, legend, alerts, zone and feed panels
      └─ utils/format.ts
```

Runtime dependencies are kept to **Express** (backend) and **React** (frontend). Everything else is development tooling: TypeScript, Vite, Tailwind, Vitest, tsx and Oxlint. The feed is fetched with Node's built-in `fetch`, validation is written by hand, and the gear icon is inline SVG.

---
