# Access quota in Postgres

This ExecPlan covers slice 3 of the contest-forge catch-up plan: move the three-runs-per-hour live
quota into ordinary Postgres behind a port. Later slices, login, and creating a hosted database are
out of scope.

## Purpose / Big Picture

A writer who starts Story Studio is allowed three live runs per hour. That count has to survive a
new serverless instance. The home page still loads when no database is configured, and starting a
live run then returns unavailable instead of calling a model. The access code is compared in
constant time. After this slice, `npm run verify` passes without a live database.

## Progress

- [x] Contract for the three-per-hour quota and the `QUOTA_STORE_UNAVAILABLE` studio error.
- [x] Tests for the window, the constant-time compare, the in-memory double, the SQL statement, and the missing-database path.
- [x] Domain window rules, application consume, Postgres adapter, and route wiring.
- [x] Docs for the new port, `DATABASE_URL`, and the fail-closed live action.

## Surprises & Discoveries

- Local `main` was behind `origin/main`. Slice 3 branches from `744ba09`, the merge of PR 37.
- The paid-call quota and the failed-code limiter shared one in-memory map. Only the three-per-hour quota moves. Failed-code attempts stay per process.
- Postgres `RETURNING` sees the new row, so a full bucket and a bucket that just filled look alike unless the statement also records whether this attempt was charged.

## Decision Log

- 2026-12-12: One current window row per client key, not a history of windows. The row is the window. Replacing it when the hour elapses keeps the check and the increment in one `INSERT ... ON CONFLICT` statement.
- 2026-12-12: `charge_accepted` is stored on that row so the same statement can report the decision. The port does not expose the column.
- 2026-12-12: The client is `postgres` with `max: 1` and `prepare: false`, so a Neon or Supabase pooler URL can run the statement. The adapter does not call Supabase Auth or Supabase storage APIs.
- 2026-12-12: A missing `DATABASE_URL` is an unset port. The application returns `QUOTA_STORE_UNAVAILABLE`. The route does not fall back to the in-memory double.
- 2026-12-12: The route opens the Postgres client inside `consumeLiveRunQuota`. A connection string the client rejects returns the same unreachable-database failure and keeps the submitted story.
- 2026-12-12: The quota key stays the client address. A missing address does not charge `unknown-client`. Expired rate-limit rows are deleted. The window uses the database clock. Remote URLs require TLS. Each form submission has an idempotency key. The port returns an unavailable result, and the exception is logged without being shown to the writer. A zero limit does not allow the first charge. Concurrent table creation retries the charge.
- 2026-12-12: The table is created on first use only when Postgres reports `42P01`. Tests never open a connection.
- 2026-12-12: Access codes are compared as SHA-256 digests with `timingSafeEqual`, so a short wrong code and a long wrong code take the same comparison.

## Outcomes & Retrospective

The quota port is in place. Tests cover the window, the double, the SQL text, and the unavailable path without a database. Production live runs stay unavailable until someone sets `DATABASE_URL`. This slice does not create that database and does not add accounts.

## Context and Orientation

`src/lib/server/liveAiAccess.ts` checks `STORY_AI_ACCESS_CODE` and limits failed attempts in process memory. `src/routes/+page.server.ts` is the only place that wires the quota port to Postgres. `src/lib/application/consumeLiveRunQuota.ts` depends on the port, not on SQL. `src/lib/adapters/persistence/postgresAccessQuota.ts` is the only module that speaks SQL. `src/lib/adapters/persistence/inMemoryAccessQuota.ts` is the test double.

A port is an interface the application calls. An adapter is the code that implements that interface against a real system. Constant-time comparison means the access check hashes both strings to the same length and compares the digests with `timingSafeEqual`, so the comparison itself does not stop at the first differing character.

## Plan of Work

Add the quota contract and port, then tests, then the domain window, the application consume function, the two adapters, and the route. Update changelog, architecture, orchestration, Vercel, tracking, and lessons. Run `npm run verify`.

## Concrete Steps

Working directory: the `pocketfm-contest-forge` repo.

    npm run verify

Success is a zero exit. Unit tests must not require `DATABASE_URL`.

## Validation and Acceptance

- A matching access code does not create a denied-attempt bucket.
- A wrong code of a different length is denied, and the compare helper uses `timingSafeEqual` on SHA-256 digests.
- Four charges in one hour allow three and limit the fourth for 3600 seconds. The limited call does not increment the count.
- A new window starts when `windowMs` has elapsed.
- The Postgres statement is one parameterized `INSERT ... ON CONFLICT` that both checks `request_count >= $4` and adds one.
- Client keys are bound parameters.
- No other production source under `src` contains SQL or imports `postgres` or `pg`.
- `load()` returns locked studio artifacts when `DATABASE_URL` is unset.
- The live action calls `consumeLiveRunQuota` before `createStoryModuleProviderFromEnv` and returns 503 for `QUOTA_STORE_UNAVAILABLE`.

## Idempotence and Recovery

The schema statement is `CREATE TABLE IF NOT EXISTS`. Re-running the app against an existing table only runs the consume statement. A failed consume does not call the model. The in-memory denied-attempt map can still be reset in tests with `resetLiveAiAccessBuckets()`.

## Artifacts and Notes

The quota table columns are `client_key`, `window_started_at_ms`, `request_count`, and `charge_accepted`. The default limit is 3 requests and 3,600,000 milliseconds.

## Interfaces and Dependencies

- `AccessQuotaPort.consume` takes a client key, `nowMs`, `maxRequests`, and `windowMs`, and returns allowed or limited.
- `consumeLiveRunQuota` opens the port inside its failure boundary. A blank URL is unavailable because the database is not configured. A throw while opening the port, including a connection string the client rejects, and a consume that throws, are unavailable because the database could not be reached. The route keeps `submittedRequest` on that failure. The port decision includes `status: 'unavailable'` with a reason. The writer-facing message stays the unavailable text, and the exception is logged separately.
- `postgresAccessQuotaFromEnv` returns undefined for a blank URL and otherwise returns the cached Postgres adapter. It can throw while constructing the client. The caller opens it inside `consumeLiveRunQuota`.
- `InMemoryAccessQuota` is the test double. The route does not construct it.
- New dependency: the `postgres` package. No Supabase client and no new hosted project.
