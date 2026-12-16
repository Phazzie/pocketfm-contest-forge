# Contest brief refresh and filing

This ExecPlan covers a failed fetch of an official contest page, and a filing of official text when
that page cannot be fetched. It follows the brief store already on main. Saved-run access is
unchanged: a library requires a signed-in user, and an anonymous cookie holds only the current run.

## Purpose / Big Picture

A writer who already started a run keeps the brief that run pinned. If a refresh cannot fetch an
allowlisted Pocket FM page, the previous brief stays, the studio still calls it stale after
2026-06-05 when that brief is `seed-2026-05-29`, and the failure is recorded. The model still
receives that brief's rules, source confidence, and freshness, and it is told not to invent a
deadline or a prize. A person can file official text, a URL, and a date. That version is a filing.
It is not a live fetch. The next run pins the current version.

## Progress

- [x] Contract for refresh attempts, the current version, and a filing acquisition.
- [x] Tests for a failed fetch, a page that lacks the claimed sentence, a filing, and run pinning.
- [x] Use cases, the in-memory double, and the Postgres statements.
- [x] Docs for the port, the stale seed, and the filing label.

## Surprises & Discoveries

- `origin/main` is `3e0e297`, the saved-run merge. This slice branches from that commit. Pull
  request 43 and `cursor/prose-rubric-gate-fc9f` stay untouched.
- A saved run already stores `pinnedBriefVersionId` and the brief JSON. Refresh and filing do not
  need a new run column. They must not update an existing run row.

## Decision Log

- 2026-12-15: Fetch only `https` URLs on `pocketfm.com`, `www.pocketfm.com`,
  `writers.pocketfm.com`, `pocket-fm-writers.com`, and `www.pocket-fm-writers.com`. Any other host
  is rejected before fetch.
- 2026-12-15: A new live version is stored only when the fetched page contains the claimed
  sentence after whitespace is collapsed. The version's only new evidence is that sentence, with
  confidence `direct`. Its freshness source is `live-research` and its acquisition is `live-fetch`.
- 2026-12-15: A prize signal on a new version is either a prize sentence that appears in the source
  text, or `The source text did not state a prize.` A failed fetch does not change the seed prize.
- 2026-12-15: A filing stores the supplied URL and the supplied calendar date. Its freshness source
  and acquisition are `filing`. It does not write a refresh-attempt row, so it cannot be read as a
  live fetch. The date is midnight UTC, and the brief is stale seven days later, the same window as
  the May 29 seed.
- 2026-12-15: The route does not gain a filing form in this slice. The use cases take the brief
  port. Only the Postgres adapter contains SQL. Tests use the in-memory double and do not open a
  network connection.
- 2026-12-15: A new version is deactivated and activated inside one transaction. A unique-index
  failure rolls back and is not reported as saved. Filed or fetched text replaces inherited rules
  the source does not contain, and that text is what the model receives. A later fetch of the same
  page stores a new snapshot with a new retrieved time. A blank refresh URL is rejected before
  insert, and an unreadable attempt row does not hide the rest of the lane.

## Outcomes & Retrospective

Failed fetches stay on `seed-2026-05-29` and record the failure. A page that does not contain the
claimed sentence does not become a version. A filing is labeled `filing`. A run pinned to the seed
still shows that version after a newer version exists, and the next run pins the newer version.
`npm run verify` passed: 55 files, 311 tests, svelte-check clean, and the production build succeeded. No studio form was added.

## Context and Orientation

`src/lib/core/ports/contestBriefStorePort.ts` is the port. `src/lib/application/refreshContestBrief.ts`
decides whether a fetch becomes a version. `src/lib/application/fileOfficialContestText.ts` stores a
filing. `src/lib/adapters/persistence/postgresContestBriefStore.ts` is the SQL.
`src/lib/adapters/persistence/inMemoryContestBriefStore.ts` is the test double.
`src/lib/application/startStoryRun.ts` already pins the current brief onto a new run and does not
need a new access rule.

A port is the interface the application calls. An adapter implements it. A filing is official text
a person supplies. A live fetch is a page this app retrieved from an allowlisted host.

## Plan of Work

Extend the brief contract and port, then the two use cases and their specs, then both adapters.
Update the changelog, architecture, orchestration, tracking, and lessons. Run `npm run verify`.

## Concrete Steps

Working directory: the `pocketfm-contest-forge` repo.

    npm run verify

Success is a zero exit. The default suite must not require `DATABASE_URL` or a network fetch.

## Validation and Acceptance

- A fetch failure leaves `seed-2026-05-29` in place, records the failure, and does not invent a prize.
- A fetched page that does not contain the claimed sentence does not become a new version.
- Filed text with a URL and a date becomes a version labeled as a filing, not as a live fetch.
- A run pinned to `seed-2026-05-29` still shows that version after a newer version exists.
- A new run pins the newer version.
- SQL stays inside the Postgres adapters.

## Idempotence and Recovery

The new table is `CREATE TABLE IF NOT EXISTS`. Filing the same text, URL, and date again keeps the
current version instead of inserting a second row. A failed fetch does not delete the seed. A
failed pin or a failed run start is unchanged.

## Artifacts and Notes

Refresh attempts use `attempt_id`, `lane`, `url`, `outcome`, `kept_version_id`, `body_hash`,
`detail`, and `recorded_at`. Outcomes are `version`, `unchanged`, `rejected`, and `failed`. A new
version is inserted with `is_current` false, then one update makes that version the only current
row for the lane.

## Interfaces and Dependencies

- `ContestBriefStorePort.readCurrent`, `saveVersion`, `recordRefreshAttempt`, and
  `readRefreshAttempts` sit beside the existing pin methods.
- `refreshContestBrief` takes a `fetchPage` function. The default tests pass a fake and do not call
  the network.
- `fileOfficialContestText` does not take a fetcher.
- No new hosted project and no change to the anonymous-run cookie.
