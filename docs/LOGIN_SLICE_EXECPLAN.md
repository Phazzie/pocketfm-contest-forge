# Login slice

This ExecPlan covers the identity port for Story Studio. Saved runs, story-run tables, and a hosted
Supabase project are out of scope.

## Purpose / Big Picture

A writer can still open the studio when sign-in is not configured, and a live run still asks for
the access code. The hourly quota key stays the client address in that mode. When `SUPABASE_URL`
and `SUPABASE_ANON_KEY` are both set, a live run requires the signed-in user id and charges that
id. It does not fall back to the address. The home page still loads either way. Tests pass without
live Supabase credentials.

## Progress

- [x] Identity contract, login configuration, and live-run access decision, with tests first.
- [x] Supabase Auth adapter as the only module that imports Supabase Auth.
- [x] Route wiring, rail controls, and docs.
- [x] `npm run verify` and a browser pass of the unconfigured studio.

## Surprises & Discoveries

- Local `main` was behind `origin/main`. This slice branches from `117c212`, the merge of PR 38.
- PR 38 already stores the hourly quota in Postgres under `client_key`. This slice puts the user id
  in that existing key. It does not add a column or a story table.
- `@supabase/ssr` `setAll` also receives cache headers. The cookie bridge writes those headers so a
  session response is not stored for another writer.

## Decision Log

- 2026-12-12: `IdentityPort.currentIdentity()` returns `unconfigured`, `misconfigured`,
  `unavailable`, `signed-out`, or `signed-in` with a user id. The quota key is that user id only
  for `signed-in`.
- 2026-12-12: Login is configured only when both `SUPABASE_URL` and `SUPABASE_ANON_KEY` are non-blank.
  One value without the other is misconfigured and fails the live run closed. Neither value keeps
  the access-code path.
- 2026-12-12: A signed-in user id must be a UUID. An address or an email in that field is treated as
  auth unavailable, not as a quota key.
- 2026-12-12: The route calls `auth.getUser()` through the gateway. It does not call `getSession()`,
  Supabase storage, or SQL for stories.
- 2026-12-12: Email and password sign-in and account creation live on the port so the route never
  imports the Supabase client. A password shorter than 8 characters is rejected before the gateway
  is called. Confirmation-required sign-up does not count as signed in.
- 2026-12-12: The anon key stays in private env. No `PUBLIC_` Supabase variable. No hosted project
  is created by this slice.

## Outcomes & Retrospective

The identity port is in place. Unconfigured deployments keep the access code and the address quota
key. Configured deployments require a user id. Tests cover the decision, the adapter mapping, and
the import boundary without a live Supabase project.

## Context and Orientation

`src/lib/server/liveAiAccess.ts` still checks `STORY_AI_ACCESS_CODE` for the unconfigured path.
`src/lib/application/resolveLiveRunAccess.ts` decides which path applies. `src/lib/application/consumeLiveRunQuota.ts`
charges `AccessQuotaPort` with the key that decision returns. `src/hooks.server.ts` builds the
identity port for the request. `src/lib/adapters/auth/supabaseAuthGateway.ts` is the only file that
imports `@supabase/ssr`.

A port is an interface the application calls. An adapter is the code that implements that interface
against a real system. The user id is the signed-in writer's Supabase Auth id. It is not an IP
address and not an email.

## Plan of Work

Add the contract and tests, then the decision, the adapter, the route, and the rail. Update
changelog, architecture, orchestration, Vercel, tracking, lessons, and `DESIGN.md`. Run
`npm run verify`. Start the dev server and run `npm run test:browser`.

## Concrete Steps

Working directory: the `pocketfm-contest-forge` repo.

    npm run verify
    npm run dev -- --host 127.0.0.1 --port 5173
    npm run test:browser

Success is a zero exit. Unit tests must not require `SUPABASE_URL`, `SUPABASE_ANON_KEY`, or
`DATABASE_URL`.

## Validation and Acceptance

- Both Supabase values blank: identity is unconfigured, the access code is checked, and the quota
  key is the client address.
- A signed-in UUID is the quota key. The access-code checker is not called. The address is not the
  key.
- Signed out, misconfigured, and unavailable do not return a quota key and do not contain the
  client address.
- A non-UUID user id is unavailable.
- The home page load returns locked studio artifacts and `identity.status === 'unconfigured'` when
  the injected port is unconfigured.
- `@supabase/` is imported only from `supabaseAuthGateway.ts`. That file calls `getUser()` and does
  not mention session reads, storage, or `CREATE TABLE`.
- Constructing the gateway does not call `fetch`.

## Idempotence and Recovery

Re-running the app with the Supabase variables unset does not call Supabase. A failed sign-in
returns the email and not the password. A failed live run still returns the submitted story.

## Artifacts and Notes

Story runs are not saved here. The quota table from the Postgres slice is unchanged. Its
`client_key` value is the user id when someone is signed in, and the client address when login is
not configured.

## Interfaces and Dependencies

- `IdentityPort` answers `currentIdentity`, `signIn`, `signUp`, and `signOut`.
- `resolveLiveRunAccess` returns `{ ok: true, quotaKey }` or `{ ok: false, failure }`.
- `createRequestIdentity` returns the port. It calls the Supabase gateway only when login is
  configured.
- New dependency: `@supabase/ssr`. No hosted Supabase project.
