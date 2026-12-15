# Contest brief versions

This ExecPlan covers slice 4 of the contest-forge catch-up plan: store the May 29, 2026 briefs as
versions, pin the version used by a live request, pass freshness into the model input, and remove
the crown demo from live story state. Refresh, operator import, and the saved-run ledger are out
of scope.

## Purpose / Big Picture

A writer sees that the contest brief is the May 29, 2026 import and that it is stale after June 5, 2026. A live run pins that version before any model call. The model receives the applicable rules,
the source confidence, and the freshness, and it is told not to invent a deadline or a prize. Live
story state no longer starts from the false heir or the crown plot. If `DATABASE_URL` is missing,
the home page still loads and the live action fails closed with the submitted draft preserved.

## Progress

- [x] Contract for brief versions, the pin, and `BRIEF_STORE_UNAVAILABLE`.
- [x] Tests for the seed dates, the in-memory double, the SQL text, the missing-database path, live story state, and the model input.
- [x] Domain model fields, Postgres adapter, route wiring, and the freshness panel.
- [x] Docs for the port, the version id, and the fail-closed live action.

## Surprises & Discoveries

- `origin/main` is `5ee6541`, the login merge. This slice branches from that commit and leaves login behavior alone.
- Empty `secrets` used to fail binge-debt and council before the model ran, because required story state treated an empty list as missing. An unknown secret list is empty, so those modules no longer require a pre-filled secret.

## Decision Log

- 2026-12-13: The seed version id is `seed-2026-05-29` for every lane. It is not the format sentence. The retrieved time stays May 29, 2026 and the stale-after time stays June 5, 2026.
- 2026-12-13: The home page reads the seed without opening Postgres. A live run pins through `ContestBriefStorePort`. The route is the only place that constructs the Postgres adapter.
- 2026-12-13: The pin is one row per live request id. Replaying the same request returns the same version. A later current version does not change a pin that already exists. The next slice can copy that id onto a saved run. This slice does not create run or step tables.
- 2026-12-13: The seed insert uses `ON CONFLICT DO NOTHING`. A unique violation leaves the existing current version in place.
- 2026-12-15: Evidence from `jsonb` is compared by source name, URL, insight, and confidence. Object key order does not reject a seeded brief.
- 2026-12-15: A pin conflict updates nothing and returns the stored row in the same statement, so a concurrent pin is not lost to the statement snapshot.
- 2026-12-13: Live story state copies the protagonist name, emotional promise, and taboo lever from the seed, plus the contest-brief rule. Antagonist, supporting cast, and secrets stay empty. Public status and status cost stay `unknown`. Accepted binge-debt output can replace the debt lists. The fixture path still uses the labeled demo story.
- 2026-12-13: Prompt versions move to `cold-open-lab.v3`, `binge-debt-ledger.v2`, `cliffhanger-futures.v3`, `trope-mutation-lab.v5`, and `council-review.v3` because the model input now carries the brief. The prose gates stay the same.

## Outcomes & Retrospective

The brief port is in place. Tests cover the seed, the double, the SQL text, the pin, and the unavailable path without a database. The page shows the stale seed. Production live runs stay unavailable until someone sets `DATABASE_URL`. This slice does not fetch the network and does not create a hosted database.

## Context and Orientation

`src/lib/core/domain/contestResearch.ts` is the seed. `src/lib/core/ports/contestBriefStorePort.ts` is the port. `src/lib/adapters/persistence/postgresContestBriefStore.ts` is the SQL. `src/lib/adapters/persistence/inMemoryContestBriefStore.ts` is the test double. `src/lib/application/pinLiveContestBrief.ts` depends on the port. `src/routes/+page.server.ts` wires the adapter after the quota charge and before the provider. `src/lib/core/story-state/storyStateValidation.ts` builds live state. `src/lib/core/domain/contestBriefModelInput.ts` builds the model fields.

A port is an interface the application calls. An adapter implements that interface. The version id is the stored identity of one brief import. Freshness is the retrieved time, the stale-after time, and whether now is past that time.

## Plan of Work

Add the version id to the brief contract, then the store contract and tests, then the domain fields, the two adapters, the pin use case, the prompt input, the live story state, and the route. Update changelog, architecture, orchestration, tracking, lessons, design, and Vercel. Run `npm run verify` and a desktop and mobile browser pass.

## Concrete Steps

Working directory: the `pocketfm-contest-forge` repo.

    npm run verify

Success is a zero exit. Unit tests must not require `DATABASE_URL` or Supabase credentials.

## Validation and Acceptance

- Every seed brief is dated May 29, 2026, stale after June 5, 2026, and version `seed-2026-05-29`.
- The page shows `stale` and `Stale after 2026-06-05` without a database URL.
- A live pin returns that version id, and a replay returns the same pin.
- The model input includes applicable rules, source confidence, freshness, and the do-not-invent instruction. It has no deadline field.
- Live story state has no false heir and no crown fact. The protagonist name still comes from the seed.
- A missing `DATABASE_URL` returns `BRIEF_STORE_UNAVAILABLE` or the existing quota unavailable result before the provider is constructed, and the action keeps `submittedRequest`.
- SQL lives only in the Postgres adapters.

## Idempotence and Recovery

The schema statements are `CREATE TABLE IF NOT EXISTS` and `CREATE UNIQUE INDEX IF NOT EXISTS`. Seeding again does not replace a current version. A failed pin does not call the model. The submitted draft stays on the form.

## Artifacts and Notes

The version table columns are `lane`, `version_id`, `brief`, `sources`, `retrieved_at`, `stale_after`, and `is_current`. The pin table columns are `request_id`, `lane`, `version_id`, and `pinned_at`.

## Interfaces and Dependencies

- `ContestBriefStorePort.pinCurrent` takes a request id and a lane and returns the pinned brief, missing, or unavailable.
- `pinLiveContestBrief` opens the port inside its failure boundary. A blank URL is unavailable because the database is not configured. A throw while opening the port is unavailable because the database could not be reached.
- `postgresContestBriefStoreFromEnv` returns unavailable for a blank URL. The route does not construct the in-memory double.
- No new hosted project, no workflow package, and no Supabase client for this store. The existing `postgres` package is reused.
