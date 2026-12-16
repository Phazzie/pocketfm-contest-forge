<!-- Created: 2026-05-26 06:16 -->

# AI Orchestration

The app should be AI-native. The deterministic adapter is a test double, not the product.
The test double is still held to the same TypeScript safety standards as live provider code: no
implicit undefined reads, no unused parameters, and no explicit `any` escapes in executable app
code. Heterogeneous story-module registries use `unknown` at lookup boundaries so module-specific
schemas still own input/output safety. Quality guards must scan only executable type escapes outside
comments and strings, while inline ESLint disable directives still require a rationale. This keeps
live provider work from hiding unsafe output normalization behind casual suppressions.

## Production Flow

1. Validate `ForgeRequest`.
2. Resolve the current contest brief version from `ContestBriefStorePort` and pin that version id.
   The model input includes the applicable rules, source confidence, and freshness. The stored
   version is the brief id, not the format sentence.
3. Build live story state from the seed and from accepted module output. Unknown facts stay unknown.
4. Run registered story modules through runtime schemas and provider adapters.
5. Run AI council roles against the seed, story state, and module outputs.
6. Normalize provider outputs into production `StoryStudioRun` artifacts.
7. Run prose quality checks.
8. Return accepted, partial, or failed AI results with clear metadata.

## Required AI Roles

- Listener Saboteur: predicts drop-off and weak curiosity points.
- Trope Criminal: mutates familiar genre promises.
- Debt Auditor: tracks promises, payoff windows, stale debts, and fake cliffhangers.
- Voice Actor Ghost: rewrites for audio clarity and performance.
- Contest Judge: compares output against prompt/rules and likely competitor patterns.
- Continuity Keeper: tracks names, secrets, relationships, objects, and unresolved reveals across episodes.

## Failure Handling

No provider key:

- Disable serious forge generation.
- Show setup guidance.
- Preserve draft input.
- Do not emit heuristic creative output.

Timeout:

- Preserve draft input.
- Show retry.
- Mark incomplete council roles.

Partial provider failure:

- Return completed role outputs only.
- Clearly mark missing roles.
- Do not backfill missing roles with heuristic prose.

Schema failure:

- Attempt one repair pass.
- If repair fails, show provider output as diagnostic only, not accepted advice.

## Story Module Boundary

Library imports in this boundary use the `#lib` package subpath. That path change does not alter
prompts, schemas, providers, or fail-closed behavior.

Each story module owns its prompt version and runtime schema. The module runner must validate:

- module input;
- required story-state fields;
- module output;
- status, issues, provenance, and tracking events.

Current registered modules:

- `cold-open-lab` can run through `LiveModuleExecutor` and the xAI provider adapter;
- `binge-debt-ledger` can run through `LiveModuleExecutor` after accepted cold-open output;
- `cliffhanger-futures` can run through `LiveModuleExecutor` after accepted cold-open and
  binge-debt output;
- `trope-mutation-lab` can run through `LiveModuleExecutor` after accepted cold-open, binge-debt,
  and cliffhanger output;
- `council-review` can run through `LiveModuleExecutor` after the prior live artifacts are accepted.

Direct module `run()` methods still fail closed in live mode unless explicitly designed otherwise.
Provider-backed production execution should go through `LiveModuleExecutor`.

`src/lib/core/ports/storyModuleProviderPort.ts` is the provider-facing contract for module JSON
generation. Providers return raw model text plus diagnostics; they do not return accepted module
output. `src/lib/application/liveModuleExecutor.ts` is the first live boundary implementation for
fake-provider tests: it validates provider requests/results, performs one balanced-object JSON repair
attempt, validates module output with the module-owned Zod schema, runs the prose quality gate, and
returns a normal `ModuleRunResult`.

The executor is not a fallback path. When a provider is unavailable, times out, throws, returns
malformed JSON, returns schema-invalid JSON, or produces weak prose, the module result is failed and
no fixture/demo output is substituted.

Current live execution is intentionally enabled only for modules with configured quality gates. The
default live quality gate registry supports `cold-open-lab`, `binge-debt-ledger`, and
`cliffhanger-futures`, `trope-mutation-lab`, and `council-review`; future modules must add a
module-specific review builder and acceptance rules before they can run through the provider
boundary. Provider JSON repair handles raw JSON, markdown-fenced JSON, or the first balanced JSON
object, but still records this as one repair attempt and fails closed if schema validation does not
pass.

The executor also enforces a configurable provider timeout. A hung provider returns a failed module
result with `PROVIDER_TIMEOUT`; it must not leave the request pending indefinitely or backfill with
fixture output.

Provider quota, billing, credit, monthly spend, and provider rate-limit blocks return
`PROVIDER_QUOTA_EXCEEDED`. This is still a failed artifact, not a fallback path. The UI should show
the issue and preserve the seed so the writer can retry after credits or spend limits are restored.
The xAI adapter normalizes common provider delimiter variants such as `rate-limit`, `rate_limit`,
and `usage_limit` before classifying those errors.

`cold-open-lab.v2` hardens the provider prompt against known prose-gate failures. It constrains
spoken variant sentences to 12-20 words, requires concrete first-minute pressure and payoff-path
language, and mirrors the deterministic gate's generic writing-advice phrase list so live output is
less likely to fail on abstract craft language such as "emotional stakes." Its prompt builder also
falls back to "the protagonist" if malformed blank name input reaches message construction, keeping
provider instructions readable without accepting invalid contracts. User-controlled names remain in
the JSON input block and are not interpolated into system instructions. `cold-open-lab.v3`,
`binge-debt-ledger.v2`, `cliffhanger-futures.v3`, `trope-mutation-lab.v5`, and `council-review.v3`
keep those gates and add the pinned brief: applicable rules, source confidence, freshness, and an
instruction not to invent a deadline or a prize. The provenance version is the brief id.
`council-review.v4` keeps that gate and adds accepted prose from the obsession graph, the drop-off
simulator, the ear test, and the repeatable ritual when those artifacts were accepted. A locked or
failed one of those tools is omitted. The prompt tells the model that an absent tool did not
produce prose. The council gate still does not require those tools, and it does not call the model
again.

`trope-mutation-lab.v4` hardens the provider prompt after production Story Studio smoke reached the
module and failed closed on multiple `PROSE_QUALITY_REJECTION` cases. Each live `mutationRule` must
include a visible rule-change cue such as except, instead, invert, mutation, only, reverse, rule,
subvert, or twist; weak conjunctions such as but and while are not accepted cues. Each live
`episodePressure` item must start with a repeatable cue (`Every episode`, `Each episode`, or
`Whenever`) and include a concrete cost word such as betrayal, debt, family, lover, public,
relationship, reputation, secret, status, or trust. The live quality gate mirrors those rules so the
prompt and acceptance criteria stay aligned instead of weakening the gate. Regression coverage
asserts the full rule-change cue list so prompt drift cannot drop accepted cue words.

`cliffhanger-futures.v2` hardens payoff warning instructions after production Story Studio smoke
rejected candidate warnings that described volatility without naming audience frustration. Each live
`payoffWarning` must now start with `Audience frustration risk:` or `Audience trust risk:` and name
a delayed payoff, fake cliffhanger, confusion, trust break, abstract lore, or hidden-proof risk. The
live quality gate enforces the same prefix.

`council-review.v2` hardens final council critique instructions after production Story Studio smoke
reached the final module and failed closed on abstract revision moves and vague risks. Every live
role `revisionMove` must include an action cue and a concrete story cost word such as debt, name,
public, relationship, status, or trust. Every live `riskIfIgnored` must start with
`Specific risk:` or `Audience risk:` and name a concrete drop, trust, confusion, fake-payoff,
stale-debt, generic-lane, or rejection risk. The live quality gate enforces those rules so the
council cannot pass generic critique as useful serial advice.

## xAI Grok Adapter

`src/lib/adapters/ai/xaiStoryModuleProvider.ts` implements `StoryModuleProvider` for the xAI
Responses API. It is a transport adapter only: it posts module prompt messages, receives raw model
text, validates the provider response shape, and returns provider diagnostics. It does not parse,
repair, or accept story-module JSON; that remains owned by `LiveModuleExecutor` and the module-owned
schemas.

The default adapter configuration is:

- endpoint: `https://api.x.ai/v1/responses`;
- model: `grok-4.7`;
- reasoning effort: `medium`;
- timeout: 120 seconds, with the route capping each live call at 55 seconds.

xAI's model docs checked on 2026-12-02 name `grok-4.7` as the Responses API model id. An empty
`STORY_AI_MODEL` uses that id. `grok-4.20-multi-agent` still runs when `STORY_AI_MODEL` is set to
it. `STORY_AI_PROVIDER` is matched without case sensitivity, and model ids are lowercased.
A provider name in `STORY_AI_MODEL`, such as `xai` or `XAI`, fails closed and does not call the API.
The Story Studio form sends `storyAiModel`. The server accepts `grok-4.7`, `claude-sonnet-5-5`, and `claude-opus-5-5`. `sonnet` and `opus` resolve to the current Claude ids. That choice sets the provider for the run. An unknown id fails closed. `npm run ai:smoke` sends the same field. `LIVE_AI_SMOKE_MODEL` chooses it, and an unset value sends `grok-4.7`. The script resolves that value with `findLiveModelChoice`, then requires every accepted module to report the resolved id and that choice's provider unless `LIVE_AI_SMOKE_PROVIDER` is set.

`reasoning.effort` still accepts `low`, `medium`, `high`, or `xhigh`. The adapter keeps `medium`
unless `STORY_AI_REASONING_EFFORT` overrides it, because Grok 4.7 reasoning at `high` or `xhigh`
can outlast the 55-second route budget. The adapter does not enable xAI built-in tools.

Required server-side environment:

- `XAI_API_KEY`
- `STORY_AI_PROVIDER=xai` when the provider variable is set
- `STORY_AI_MODEL=grok-4.7` unless overridden for a deliberate test
- `STORY_AI_REASONING_EFFORT=medium` unless deliberately testing costlier reasoning

Required provider account state:

- The xAI team tied to `XAI_API_KEY` must have available credits and monthly spend headroom.
- If xAI returns billing or permission `HTTP 403`, Story Studio must fail closed and the deployed
  smoke cannot prove an accepted live run until credits or spend limits are restored.

No provider call is allowed from Svelte client code. Server-side load and action code select the
adapter through `createStoryModuleProviderFromEnv`.

## Anthropic Adapter

`src/lib/adapters/ai/anthropicStoryModuleProvider.ts` implements the same `StoryModuleProvider` port
for the Anthropic Messages API. Story modules, prompts, quality gates, and the page stay shared.
The factory in `src/lib/adapters/ai/storyModuleProviderFactory.ts` returns this adapter only when
`STORY_AI_PROVIDER=anthropic`. Unset or `xai` keeps the xAI adapter. Any other value fails closed
and does not call a provider.

Public Messages API documentation checked on 2026-12-01
(`https://platform.claude.com/docs/en/api/messages` and
`https://platform.claude.com/docs/en/build-with-claude/working-with-messages`) fixes the transport:

- endpoint: `https://api.anthropic.com/v1/messages`;
- header `anthropic-version: 2026-10-21`;
- header `x-api-key` carries the credential;
- body field `max_tokens` is required, and the adapter sends 8192;
- system prompt text is sent in the top-level `system` field, not as a `messages` role;
- reply text is read from `content` blocks whose `type` is `text`;
- a `stop_reason` of `max_tokens` is a partial result, not accepted output.

Required server-side environment when Anthropic is selected:

- `ANTHROPIC_API_KEY`
- `STORY_AI_PROVIDER=anthropic`
- `STORY_AI_MODEL` set to `claude-sonnet-5-5`, `claude-opus-5-5`, or the short name `sonnet` or `opus`

The adapter does not default a model id. A missing model fails closed before fetch. `sonnet` and `opus` are the only family names it rewrites, and both point at the current 5.5 Messages API ids checked on 2026-12-02. Any other non-provider model string is sent unchanged so an explicit id still works. This slice does
not call Anthropic and does not prove prose quality.

`src/routes/+page.server.ts` exposes the production server-side live path through the
`runLiveStudio` and `advanceStoryRun` form actions. Advance passes private env values into the
provider selected by the saved run's model on the server. When `SUPABASE_URL` and `SUPABASE_ANON_KEY` are both unset, the
action still authorizes the request with `STORY_AI_ACCESS_CODE` and charges the three-runs-per-hour
quota to the client address. When both are set, the action requires the signed-in user id from
`IdentityPort` and charges that id. It does not fall back to the address, and it does not accept
the access code in place of a session. The Supabase Auth adapter is the only code that calls
Supabase Auth, and it uses `getUser()` so the id is checked with the auth server. Tests do not need
live Supabase credentials. The route wires `AccessQuotaPort` to ordinary Postgres when
`DATABASE_URL` is set. The same URL stores contest brief versions and saved runs. After the quota
charge, the action pins the current brief through `ContestBriefStorePort`, writes the run, and
returns without calling a model. A later advance request runs one wave. The action returns
`QUOTA_STORE_UNAVAILABLE`, `BRIEF_STORE_UNAVAILABLE`, or `RUN_STORE_UNAVAILABLE` and does not call a
model when the URL is missing or the run table is missing. A writer request does not create the run
tables. It also fails when the client rejects the connection string while it is constructed, or when
the quota, brief, or run statement cannot be completed.
Construction runs inside that same failure boundary, so the submitted story stays on the form. The quota port returns an explicit unavailable result. Operators get the exception in the server log. The writer still sees the unavailable message. A missing client address does not charge the shared unknown-client key. Each form submission carries an idempotency key so a lost response does not charge the hour twice. The access code comparison uses a fixed-length SHA-256 digest and `timingSafeEqual`. Failed
access-code attempts still use a per-process limiter. The action returns a `StoryStudioResponse`
for the UI to render. Provider failures remain visible as failed or locked story artifacts; the
action does not replace them with fixture prose.

The production action also respects the writer's selected mechanisms before spending provider calls.
`cold-open-lab`, `obsession-graph`, `binge-debt-ledger`, `drop-off-simulator`, `ear-test`,
`cliffhanger-futures`, `trope-mutation-lab`, and `repeatable-ritual` run only when their matching
mechanism is selected; otherwise their artifacts remain locked and no provider request is made for
that module.
`obsession-graph` needs the seed and the pinned brief. It does not read a cold open.
`drop-off-simulator` needs an accepted cold open. It names a minute that appears in that opening.
`ear-test` needs an accepted cold open. It quotes a spoken line from that opening and does not read
the first-minute question. If the cold open is off, or no cold open is accepted, those steps stay
locked and make no provider call. `council-review` runs only after the original four live artifacts
are accepted. A failed obsession graph, a failed drop-off, a failed ear test, or a failed ritual
does not block it. Accepted prose from those tools is copied into the council input. Locked or
failed prose is not. If the cold open is off, the ear test and the drop-off simulator are not in
that input.

The run order is declared in `src/lib/core/domain/storyStudioRunPlan.ts`. The first submit saves the
run and does not call a model. Each later request advances at most two ready steps through
`RunLiveStoryStudio.runSavedStep` and the existing live executor. Accepted steps are not run again.
The first wave can run the cold open and the obsession graph together. A provider failure on the
graph is a failed step and does not invent prose. The steps that have not run stay pending. The
second wave can run the promise ledger and the drop-off simulator together, because both wait only
on an accepted cold open. A provider failure on the drop-off is a failed step and does not invent
prose. The ear test also waits only on that cold open, so it is ready in the same wave as the ledger
and the drop-off. A wave still leases two steps, so the ear test runs on the following wave, beside
cliffhanger futures. A provider failure on the ear test is a failed step and does not invent prose.
Trope mutation and council stay pending after an ear-test failure. The repeatable ritual waits on
an accepted cold open and accepted endings, so it runs in the same wave as trope mutation, after
cliffhanger futures is accepted. When the obsession graph is accepted, the ritual input copies that
graph. When it is not, the input has no graph and the prompt says not to invent one. A provider
failure on the ritual is a failed step and does not invent prose. Council stays pending. Council
review still waits only on the original four artifacts. When council runs, it uses an accepted
obsession graph, drop-off, ear test, or ritual and leaves a locked or failed one out of the input.
A deselected live module stays locked and makes no provider call. The obsession graph, the drop-off
simulator, the ear test, and the
repeatable ritual use the same prose floor and rubric as the other live modules. For the graph,
that includes the lines the board shows besides the bargain text. For the drop-off, that includes
the minute, the sentence before the drop, the reason, and the replacement. For the ear test, that
includes the quoted line, the reason, and the spoken rewrite. For the ritual, that includes the
ritual, the forbidden variation, the escalation, and the repeatable cue. A minute has to appear in
the accepted opening. The preceding sentence and the ear-test quoted line have to occur in that
opening, as a quote, not a paraphrase. The ear test reads only the winner's spoken line, so a
first-minute question is not a quote. An id does not count. If the opening names no minute, the cold
open itself is the first minute. A ritual that ignores an accepted graph fails. A rubric miss is a
failed artifact. The gate does not call the provider a second time.

The route uses a deployment-specific budget for the full Story Studio chain. The SvelteKit Vercel
adapter is configured with a 300-second function max duration, while the route's xAI transport
timeout is 55 seconds and the executor wrapper timeout is 56 seconds per module. That caps the
five-module worst case below the Vercel Fluid Compute default maximum while still failing closed
with visible module failures if a provider call hangs or times out. `RunLiveStoryStudio` also
checks the remaining request budget before starting each provider call and locks the next artifact
when less than 70 seconds remain in the 285-second application budget, so Vercel can return a typed
Story Studio response instead of a platform timeout page.

`src/lib/core/contracts/storyStudioContract.ts` now defines the production Story Studio response
shape. `src/lib/application/runLiveStoryStudio.ts` is the first application use case for that
contract: it runs the existing live `cold-open-lab` provider path, maps the module result into a
production artifact, runs `binge-debt-ledger` from accepted cold-open variants, runs
`cliffhanger-futures` from accepted cold-open and debt-ledger output, runs `trope-mutation-lab` from
accepted cold-open, debt-ledger, and cliffhanger output, and runs `council-review` after those live
artifacts are accepted. Locked artifacts are explicit product states, not fallback prose.

The Svelte page renders this `StoryStudioRun` contract directly. It no longer imports
`createDefaultForge()`, computes deterministic forge output in the browser, or shows heuristic
readiness scores as production advice. The default request lives in
`src/lib/application/defaultForgeRequest.ts` so the route can populate controls without importing
the deterministic fixture forge.

Submitted-request equality for live result display lives in
`src/lib/application/forgeRequestEquality.ts`, not in the Svelte route. The route can decide whether
the latest action response still matches visible controls without owning story/request comparison
rules.

Contest freshness is contract-backed rather than a UI string. Curated briefs carry `retrievedAt`,
`staleAfter`, and a source warning; `StoryStudioRun.contestFreshness` derives `fresh`, `stale`, or
`unknown` from those dates and keeps stale warnings visible while still allowing a live run. A
refresh fetches only an allowlisted official Pocket FM page and stores a new version only when the
claim quotes text from that page. A failed fetch keeps the pinned brief the model already has,
including its rules, source confidence, freshness, and the instruction not to invent a deadline or
a prize. Filed official text is source `filing`. It is not a live fetch. A saved run keeps the
brief version it pinned, and the next run pins whatever version is current.

## Provider Tracking

Every live AI result should record:

- provider;
- model;
- prompt version;
- contest brief version or retrieval date;
- latency;
- completion status;
- schema repair attempts;
- user-accepted changes.

Every module result should additionally record module ID, module version, quality gate status, story-state events, and whether the result opened, paid, or staled any serial debt.

## Test Strategy

- Unit tests use deterministic test doubles.
- Contract tests assert schema and error behavior.
- Integration tests may use live providers behind explicit env flags.
- Deployed live smoke runs through the manual `Live AI Smoke` GitHub Actions workflow after Vercel
  env vars and the repo access-code secret are configured. The smoke request must post to the
  SvelteKit action with the target deployment origin so CSRF protection still rejects true
  cross-site form posts.
- Production smoke was locally proven on 2026-05-29 against
  `https://pocketfm-contest-forge.vercel.app` with accepted `xai`
  `cold-open-lab.v2` output.
- Browser tests should verify unavailable, loading, partial, and success states.
