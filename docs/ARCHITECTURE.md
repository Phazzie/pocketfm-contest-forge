<!-- Created: 2026-05-26 01:35 -->

# Architecture

This app is intentionally shaped as a hexagonal SvelteKit application.

## Layers

- Core contracts: `src/lib/core/contracts`
- Core domain: `src/lib/core/domain`
- Core story state: `src/lib/core/story-state`
- Ports: `src/lib/core/ports`
- Application use cases: `src/lib/application`
- Story modules: `src/lib/story-modules`
- Adapters: `src/lib/adapters`
- Svelte presentation: `src/routes`

The Svelte route imports application use cases, but application code does not import Svelte.
Fixture/demo story intelligence is behind `StoryIntelligencePort`, provider-backed live modules are
behind `StoryModuleProvider`, and contest research is behind `ContestResearchPort`.

Story modules are pluggable runtime-schema-backed tools. Each module owns:

- `contract.ts` with Zod input/output schemas;
- `prompts.ts` with versioned prompt text;
- `fixtures.ts` for deterministic fixture/demo mode;
- `module.ts` with quality gates, required story state, provenance, issues, and tracking events;
- `module.spec.ts` and `README.md`.

`src/lib/story-modules/registry.ts` is the static registry. `src/lib/application/moduleRunner.ts`
validates fixture/demo story state, module input, and module output before a result can be accepted.
The fixture/demo forge use case maps accepted module runs into `ForgePlan.moduleResults`.

`src/lib/application/liveModuleExecutor.ts` is separate from `ModuleRunner`. It orchestrates
provider-backed module execution by calling the core provider port, repairing malformed JSON exactly
once, validating the module-owned output schema, applying the prose quality gate, and preserving
provider diagnostics in provenance/tracking events. Keeping this service separate prevents provider
diagnostics and repair policy from leaking into fixture/demo module implementations.

`src/lib/application/runLiveStoryStudio.ts` is the production live use case. It validates a
`ForgeRequest`, resolves the contest brief, builds story state, and runs the live story modules
through `LiveModuleExecutor` in the order declared by `src/lib/core/domain/storyStudioRunPlan.ts`.
The obsession graph is one of those live modules. It needs the seed and the pinned brief, and it
does not read a cold open. The drop-off simulator is also live. It runs only after an accepted cold
open and names a minute that appears in that opening. The ear test is live on the same dependency.
It quotes a spoken line from that opening. The repeatable ritual is live beside trope mutation. It
runs from an accepted cold open and accepted endings, and it uses an accepted obsession graph when
one exists. It does not invent a graph, and it does not call a provider when the cold open or the
endings are missing. Council review does not wait on it. The use case returns
a `StoryStudioResponse` with accepted, failed, rejected,
or locked artifacts. The Svelte page submits to `runLiveStudio`. The route asks `IdentityPort` who is signed in.
`src/lib/adapters/auth/supabaseAuthGateway.ts` is the only module that imports Supabase Auth. When
`SUPABASE_URL` and `SUPABASE_ANON_KEY` are both unset, the port reports login as unconfigured, the
route keeps the access-code check, and the quota key stays the client address. When both are set,
a live run requires the signed-in user id and passes that id to `consumeLiveRunQuota`. A missing
session, a half-set configuration, or an auth outage fails closed and does not use the address.
Story-run tables are not part of this slice, and the auth adapter does not call Supabase storage.
The route then asks `consumeLiveRunQuota` to charge one unit through `AccessQuotaPort` before it
constructs a provider. It then asks `pinLiveContestBrief` to pin the current contest brief through
`ContestBriefStorePort`. The Postgres adapters are the only code that speaks SQL. In-memory doubles
implement the same ports for tests. A missing `DATABASE_URL` leaves both ports unset, so the live
action returns unavailable and the home page still renders the locked studio from the May 29, 2026
seed. That seed is version `seed-2026-05-29` and is stale after June 5, 2026. The page shows the
version id and that staleness. The pinned id is stored on the saved run. Starting a run writes that run and one step per artifact,
then returns without calling a model. A later request leases ready steps, runs at most one wave
through `RunLiveStoryStudio.runSavedStep`, and saves the result only while the lease is still held.
Opening the run does not charge quota. Private env values
are passed to the provider adapter without exposing them to the browser. A refresh fetches only an
allowlisted official Pocket FM page. It adds a version only when the claim quotes text that was in
that page. A failed fetch keeps the previous brief, including `seed-2026-05-29` when that version is
still current, labels it stale, and records the failure. A person can file official text with a URL
and a date. That version is a filing, not a live fetch. A saved run keeps the brief it pinned. A
later refresh does not rewrite it. The next run pins the current version. The route is still the
only place that wires adapters, and this slice does not add a studio form for the filing.

Live story state is built from the seed and from accepted module output. It does not invent an
antagonist or a crown plot. Fields the seed does not supply stay unknown. The model input for each
live module includes the pinned version id, the applicable rules, the source confidence, and the
freshness, including an instruction not to invent a deadline or a prize.

## Contract/Test Driven Development

The fixture/demo seam is `ForgeRequest -> ForgePlan`, defined in `contestForgeContract.ts`. The
production live seam is `ForgeRequest -> StoryStudioResponse`, defined in
`storyStudioContract.ts`. Module-level seams are defined by each module's Zod schema and are
validated at runtime.

Tests assert:

- weak prompt-wrapper requests are rejected by contract validation;
- the default use case returns research-backed evidence;
- unconventional mechanisms such as `retention-black-box` and `cliffhanger-futures` are present;
- the AI council runbook is emitted as a contract artifact;
- initial story modules are discoverable through the registry and reject duplicate IDs;
- the module runner returns typed success and typed validation failures;
- the scaffold script creates complete module folders in a temp directory;
- retention scoring covers the full pilot beat map;
- application output is serializable and independent from Svelte components.

## Adapter Strategy

The fixture/demo app path uses deterministic local adapters and fixture-backed modules so tests can
run without API credentials. This is labeled as `fixture-demo` output and is not the production
creative path. Live mode fails closed until provider adapters and module-specific quality gates
exist; it must not silently replace failed AI with deterministic prose.

The provider boundary is testable with fake providers and is called by the server-side Story Studio
route action. Real adapters belong under `src/lib/adapters` and must implement the core port without
exposing provider keys to the browser.
