# Destination ranking engine (skeleton)

Ranks destinations for a trip to **one destination**. Based on the algorithm document
`Step 1 - Project Specification/Plan & Go – אלגוריתמי דירוג אישיים וקבוצתיים.pdf`.
The LLM describes destinations; the code computes every score.

## Run

Needs Node.js 22 or later.

```
cd server
npm install
npm run demo   # prints every step for a group trip and a single planner
npm test
```

## Flow

| Step | File | What it does |
|---|---|---|
| 1. Candidates | `candidates.ts` | Destinations (open, list or fixed) × dates that suit everyone |
| 2. Filter | `filter.ts` | Rejects a candidate when a member has no round trip or would miss a must-attend event |
| 3. Algorithm 1 | `tags.ts`, `fit.ts` | LLM yes/no tags, checked in code, then a fit per member |
| 4. Algorithm 2 | `score.ts` | One group score per candidate, sorted, with tie-breaks |

`ranking-engine.ts` connects the steps. All weights are in `weights.ts`.

```
fit      = 0.7 interests + 0.15 pace + 0.15 limitations
fit      = 0.8 fit + 0.2 preferred city                      (if the member chose cities)
score    = 0.7 group fit + 0.15 travel + 0.15 fairness − connection penalty
score    = 0.8 fit + 0.2 travel − connection penalty         (single planner)
```

Travel and fairness use round-trip flight time, connection waits included. A stop in either direction counts as one connection.

The organizer chooses the destination mode when creating the trip:

| Mode | Destinations checked | LLM suggests |
|---|---|---|
| `open` | Cities members prefer, then LLM suggestions, up to 10 | Yes |
| `list` | Only the 2 to 10 listed cities | No |
| `fixed` | One city; only dates are compared | No |

In `list` and `fixed`, preferred cities only raise the fit. The LLM still tags destinations in every mode.

## Real and mock

The calculation, filter and date logic are real and tested, including the worked examples from the document.
The LLM, the flight search and the tag table are mocks behind the interfaces in `providers.ts`.
Not built yet: NestJS module and API, background jobs, database, trade-off explanations.

## Assumptions where the document does not decide

- "Prefers direct" costs points and does not disqualify.
- The organizer sets a range of trip lengths in nights. Length does not affect the score.
- At most 10 destinations and 30 candidates are checked, so fewer destinations get more date ranges each: 3 for 10 destinations, 10 for 3, up to 30 for a fixed one. They are shared between the lengths, shortest first, and spread from the earliest to the latest possible stay.
- A must-attend event's city is the only destination. The search stops if events are in two cities, or if the city is not in the list or not the fixed one.
- Stays that start before the event's day are preferred; same-day arrival is used only when there is nothing earlier.
- A member whose own city is the destination needs no flight: ratio 1, no connection penalty.
- Unless the destination is fixed, each one is shown once, with its best dates.
- Scores that round to the same whole percent are a tie.
- The connection penalty also applies to a single planner.
- If a member chose only cities, their fit is the city part alone. If nobody chose anything, fit is left out of the score.
