<!-- Created: 2026-05-26 06:16 -->

# Changelog

## Unreleased

- Council review still runs when the original four artifacts are accepted. An accepted obsession graph, drop-off simulator, ear test, or repeatable ritual is included in that council input, including the graph's desire. A locked or failed one of those tools is left out and is not described as if it had produced prose. The council gate does not require them and does not call the model again. If the cold open is off, the ear test and the drop-off simulator stay out of the council input. The prompt is `council-review.v4`.
- The repeatable ritual is a live Story Studio step. It runs after an accepted cold open and accepted endings, in the same wave as the trope lab. When an obsession graph is accepted, the ritual uses that graph. Without an accepted graph, it still runs from the cold open and the endings and does not invent a graph. If the cold open or the endings are missing, the step stays locked and makes no provider call. The card shows the ritual, the forbidden variation, the escalation, and the repeatable cue. Those lines use the same prose floor and rubric as the other live modules. A ritual that ignores an accepted graph fails the quality gate. A rubric miss is a failed artifact, and the gate does not call the model again. A provider failure is a failed step and does not invent prose. The steps that have not run stay pending. Turning off Serial DNA still locks the card. Council review does not wait on this step.
- The ear test is a live Story Studio step. It runs only after an accepted cold open and quotes a spoken line from that opening. A line that does not occur in the opening fails the quality gate. Whitespace and case do not change the quote, and an id does not count. The card shows the quoted line, the reason, and the one-breath rewrite. Those lines use the same prose floor and rubric as the other live modules. A rubric miss is a failed artifact, and the gate does not call the model again. A provider failure is a failed step and does not invent prose. The steps that have not run stay pending. Turning off Audio Mouthfeel still locks the card. If the cold open is off, or no cold open is accepted, the step stays locked and makes no provider call. Repeatable ritual stays unshipped.
- The drop-off simulator accepts an artifact only when the preceding sentence occurs in the accepted cold open. A matching minute is not enough if that sentence is invented or paraphrased.
- The drop-off simulator is a live Story Studio step. It runs only after an accepted cold open, in the same wave as the promise ledger, and it names a minute that appears in that opening. If the opening names no minute, the minute is the first minute, because the cold open is that minute. A minute that is not in the opening fails the quality gate. An id does not count as the minute. The card shows the minute, the sentence before the drop, the reason, and the replacement. Those lines use the same prose floor and rubric as the other live modules. A rubric miss is a failed artifact, and the gate does not call the model again. A provider failure is a failed step and does not invent prose. The other steps stay pending. Turning off Retention Black Box still locks the card. If the cold open is off, or no cold open is accepted, the step stays locked and makes no provider call. Ear test and repeatable ritual stay unshipped.
- The obsession graph is a live Story Studio step. It runs from the seed and the pinned brief, in the same wave as the cold open, and it does not need a cold open. A graph that names no desire from that seed fails the quality gate. Short desire words such as love, win, and foe still count, and a seed whose words are all too small to keep can still pass when the graph quotes that promise. An identifier or slug does not count as the desire. Node wants, punishments, bargain desire, and cost are shown, so those lines pass the same prose floor and rubric as the bargain text. A rubric miss is a failed artifact, and the gate does not call the model again. A provider failure is a failed step; the other steps stay pending. Turning off Desire Lattice still locks the card. Drop-off simulator, ear test, and repeatable ritual stay unshipped.
- Activating a contest brief version clears the previous current row and marks the new row inside one transaction, and a failed activation is not reported as saved. Filed and fetched text is what the model receives as the applicable rules. A later fetch of the same page records a new fresh snapshot without changing a run that already started. A blank refresh URL is rejected before it is stored.
- A failed contest-brief refresh keeps the previous version, including `seed-2026-05-29` when that is still current, labels it stale, and records the failure. The model still receives that brief's rules, source confidence, and freshness, and it is told not to invent a deadline or a prize. A fetched page becomes a version only when it contains the claimed sentence, and only an allowlisted official Pocket FM page is fetched. A person can file official text with a URL and a date. That version is a filing, not a live fetch. Reopening a run shows the brief pinned on that run. A later refresh does not rewrite it. A new run pins the current version.
- Accepted live module prose now has to meet the prose rubric as well as the existing floor. A line can still fail the floor for generic advice. A line that clears the floor and misses specificity, a concrete stake, or a voice that can be read aloud is a failed artifact. A known place word is a signal, not the only way to show a scene. Spoken lines that say "look at" or "see the" stay playable. A line that depends on an image the listener cannot hear still fails. The gate does not call the model again. Council review stays the critique.
- A saved-run library is shown only to the signed-in owner. The browser cookie identifies the current run so a refresh can continue it, and it does not collect a list of anonymous runs. When sign-in is unset, the access code still starts that one current run.
- Saved runs keep generated prose, provenance, and the writer's seed and model. Continue and delete act on the run open in that tab. A lost anonymous start can restore the cookie without sending the saved story to a caller who does not already hold it. A missing run table stays unavailable. A failed advance still shows the saved run.
- A live Story Studio submit now saves the run before any model call. It checks access, charges one quota unit, pins the current brief version, writes one step per artifact, and sets an HttpOnly cookie. While the tab stays open, the page asks for the next wave of at most two ready steps. Reload shows the accepted work and does not charge again. Continue runs the next pending step. A late response cannot overwrite a step whose lease expired. Two advances cannot both call the model for the same step. Signed-in writers see only their runs. With login unset, the cookie is the only way to read or delete the run, and the address is not stored as the owner. A missing database still loads the home page. A missing run table fails closed, keeps the submitted seed, and does not look like an empty library. A failed model call stays a failure.
- A stored contest brief still pins when Postgres returns evidence objects with a different key order. Two live requests that pin the same submission both receive the stored pin instead of an unavailable brief store.
- Contest briefs are stored as dated versions. The May 29, 2026 briefs stay seed data and stay stale after June 5, 2026. The studio shows that version id and that staleness. A live run pins the current version through a port before it calls a model. The model input includes the applicable rules, source confidence, and freshness, and it is told not to invent a deadline or a prize. The stored version is `seed-2026-05-29`, not the format sentence. Live story state no longer invents the false heir or the crown story. Unknown facts stay unknown. If `DATABASE_URL` is missing, the home page still loads, and a live run that needs the brief store fails closed and keeps the submitted draft. This slice does not refresh briefs, import operator text, or save the run ledger.
- Signing in, creating an account, or failing to sign out keeps the story draft. A wrong password, a confirmation-required account, and the redirect back to the studio all restore the title, seed, model, and access code. A failed sign-out shows its error while the writer is still signed in.
- Sign-in is optional until `SUPABASE_URL` and `SUPABASE_ANON_KEY` are both set. The home page still loads, and a live run still uses the access code and the client address for the hourly quota. When both values are set, a live run requires the signed-in user id and charges that id. It does not fall back to the address. Only the Supabase Auth adapter talks to Supabase Auth. Story runs are not stored in this slice, and the app does not call Supabase storage.
- A live run no longer charges the shared unknown-client key. A missing client address returns unavailable and does not increment. Expired quota rows are deleted. The window uses the database clock. The quota statement times out. Remote Postgres requires TLS, and localhost may connect without it. One form submission keeps an idempotency key so a lost response does not charge twice. The quota port returns an explicit unavailable result, and the exception is logged for operators without being shown to the writer. A zero or negative limit does not allow the first charge. Two requests can create the quota tables at the same time.
- A malformed `DATABASE_URL` is handled with the same quota-unavailable response as a database the app cannot reach. The submitted story stays on the form instead of an unhandled 500.
- The three-runs-per-hour live quota now lives in ordinary Postgres behind `AccessQuotaPort`. Only the Postgres adapter speaks SQL. Tests stand in with an in-memory double and do not open a database. Access codes are compared with SHA-256 digests and `timingSafeEqual`. If `DATABASE_URL` is unset, the home page still loads the locked studio, and starting a live run returns unavailable without calling a model. Failed access-code attempts stay in a per-process limiter. This slice does not add login or create a hosted database.
- Declared the Story Studio run order. The five live modules still run as they do now. Drop-off simulator, obsession graph, ear test, and repeatable ritual show cards that say the live module is not shipped yet, and they do not generate.
- Live smoke resolves the chosen model through `findLiveModelChoice` and, when `LIVE_AI_SMOKE_PROVIDER` is unset, accepts only the provider assigned to that model.
- A wrong live access code now says to enter the code to run Story Studio.
- The five-module Grok 4.7 smoke was not run from this agent. No xAI call was made, so there is no latency to record. The access code and `XAI_API_KEY` were not readable here, and GitHub refused workflow dispatch with HTTP 403.
- Live AI smoke sends `storyAiModel`. `LIVE_AI_SMOKE_MODEL` chooses it, and an unset value sends `grok-4.7`. The script checks that every accepted module reports that model, and it prints each module's latency. The manual workflow pins that run to `grok-4.7` and provider `xai`.
- The Story Studio model menu now accepts Claude Sonnet or Claude Opus. Short names `sonnet` and `opus` resolve to `claude-sonnet-5-5` and `claude-opus-5-5`. Unknown model ids still fail closed.
- Added a Model menu on the Story Studio form. The server allowlist picks the provider, and an unknown id fails closed.
- Pinned the `tar` override to 8.0.5 so `npm audit --audit-level=moderate` stays green after new node-tar advisories.
- Changed the default xAI model to `grok-4.7`. Provider names are matched without case sensitivity. A provider name in `STORY_AI_MODEL`, such as `XAI`, fails closed instead of being sent as a model id.
- UI smoke cleanup now treats a zombie-only server process group as stopped. A terminated grandchild can remain in the group when PID 1 does not reap orphans, and a signal probe still succeeds for that zombie.
- Preview UI smoke now refuses to start `vite preview` without the production server manifest from `npm run build`, and fails if the preview server process group is still running after cleanup. CI still runs `npm run verify` before `npm run verify:ui`.
- Replaced the deprecated SvelteKit `$lib` alias with Node `#lib` subpath imports. Imports now use explicit module extensions, and Kit config no longer sets `alias`.
- Updated dependencies so `npm audit --audit-level=moderate` passes again, including SvelteKit 3. Kit configuration now lives in `kit.config.js` and is passed to the Vite plugin, because SvelteKit 3 no longer reads `svelte.config.js`. Private environment variables are declared in `src/env.ts` and read from `$app/env/private`. Missing values still fail closed.
- Pinned the Verify job to Ubuntu 24.04 so Playwright 1.60 can install Chromium. The current `ubuntu-latest` image is 26.04, which that Playwright release does not support.
- Added an Anthropic Messages API story-module provider behind the existing provider port. A `max_tokens` stop is returned as a partial result instead of accepted output. `STORY_AI_PROVIDER=anthropic` selects it and requires `ANTHROPIC_API_KEY` and `STORY_AI_MODEL`; an unset provider still uses xAI. Unknown provider values fail closed. The live smoke script accepts `xai` or `anthropic`, or `LIVE_AI_SMOKE_PROVIDER` when a run must match one provider.
- Archived the finished story-module work order to `docs/history/2026-05-26-story-module-platform-spec.md` and removed it from the next-execution-plan reading list.
- Added a provider quota/billing failure code so xAI credit, billing, monthly spend, and provider
  rate-limit blocks surface as clear fail-closed Story Studio artifact issues, including common
  `rate-limit`, `rate_limit`, and `usage_limit` provider wording.
- Polished the Story Studio production UI toward `DESIGN.md` with collapsible seed sections, a
  dark story thesis band, artifact runway, expanded status counts, sticky judge rail, provider
  trail, and recent tracking feed.
- Moved Story Studio submitted-request equality helpers out of the Svelte route and into the
  application layer with unit coverage.
- Improved Story Studio validation issue rendering so global errors do not show an empty field
  prefix.
- Extracted the Story Studio route into typed Svelte components for the seed rail, live run panel,
  module boards, quality gates, provenance, and locked artifact states.
- Hardened `council-review.v2` after production smoke reached the final module and rejected role
  advice without concrete revision costs or specific risk-if-ignored cues.
- Hardened `trope-mutation-lab.v4` after production smoke rejected a mutation rule without a
  visible inversion/subversion cue; live mutation rules must now include an explicit rule-change
  word.
- Expanded the `trope-mutation-lab.v4` prompt regression so it asserts the full accepted
  rule-change cue list and rejects weak conjunction-only rules such as `but`.
- Hardened `cliffhanger-futures.v2` after production smoke rejected payoff warnings that described
  volatility without naming audience frustration; live warnings must now start with an audience-risk
  prefix.
- Hardened `trope-mutation-lab.v2` after production smoke reached the module and rejected weak
  episode pressure; live pressure items must now start with a repeat cue and carry concrete
  recurring costs.
- Made the live Story Studio runner respect selected mechanisms before provider execution, returning
  locked artifacts for deselected live tools instead of spending xAI calls.
- Excluded the live-only `council-review` module from fixture/demo forge output until that path has
  an explicit fixture input contract.
- Made idle Story Studio lane changes render the selected contest brief's locked artifacts instead
  of continuing to show the default medieval brief.
- Expanded trope-mutation live quality review with genre-aware scene terms so non-medieval contest
  lanes are not rejected by a medieval-only proof vocabulary.
- Declared the Vercel function max duration and bounded route-level Story Studio provider timeouts
  so sequential live module hangs fail closed inside the deployment budget.
- Increased the route-level Story Studio provider budget after production smoke proved 45 seconds
  was too tight for `grok-4.20-multi-agent` cold-open generation.
- Added a remaining-time guard to the live Story Studio runner so it locks the next artifact before
  starting a provider call that could outlast the Vercel request budget.
- Added the runtime-schema-backed Story Module Platform with Zod contracts, module registry, module runner, provenance, statuses, issues, and tracking events.
- Converted `cold-open-lab`, `cliffhanger-futures`, `binge-debt-ledger`, and `trope-mutation-lab` into first-class modules with owned contracts, prompts, fixtures, tests, and README files.
- Added story-state contracts for protagonist, antagonist, supporting cast, desire/taboo, secrets, mechanics, episode history, debt ledgers, continuity facts, writer decisions, and accepted/rejected AI suggestions.
- Added `npm run scaffold:module` for generating new story module folders and tests.
- Added guard scripts for repo hygiene, registered module shape, live-mode fallback prevention, docs drift, and one-command UI verification.
- Added installable git hook templates for pre-commit and pre-push checks.
- Added GitHub Actions CI for `npm run verify` and UI smoke verification.
- Added a manual `Live AI Smoke` GitHub Actions workflow for proving deployed Grok output from a
  public URL after the access-code secret is configured.
- Added `npm run deploy:readiness` to audit main CI, open PRs, GitHub workflow/secret setup, Vercel
  linkage, and deployed smoke URL before claiming demo readiness.
- Gave the scaffold-module subprocess test a named explicit timeout to avoid false local hook
  failures under full verification load.
- Added stricter TypeScript and ESLint quality gates with documented escape-hatch enforcement.
- Removed the final explicit `any` from executable app code and tightened the type-escape guard to
  allow zero approved explicit `any` lines while using `unknown` at heterogeneous story-module
  registry boundaries.
- Updated pinned GitHub Actions dependencies to Node 24-compatible action releases.
- Hardened quality guard scripts so they do not count their own diagnostic strings as violations.
- Hardened quality PR review fixes for inline ESLint disable detection, explicit type-escape scanning,
  UI verification timeout validation, bounded HTTP probes, bounded browser smoke commands, and pinned
  least-privilege CI actions.
- Switched CI UI smoke verification to production preview mode after the verified build.
- Hardened UI verification cleanup so preview/dev server process groups are terminated after smoke.
- Replaced `adapter-auto` with explicit Vercel adapter configuration on Node 22.
- Added Vercel deployment runbook and server-only environment variable guidance.
- Extended UI verification startup tolerance for slower cold Vite starts.
- Hardened pre-push checks so nested verification commands do not inherit Git hook stdin.
- Added a deterministic lint runner that disables Node compile cache for ESLint on runtimes where it can hang.
- Added repo-local OpenAI Cookbook-style ExecPlan governance in `.agent/PLANS.md`.
- Converted the next autonomous execution plan into a living ExecPlan with progress, discoveries, decisions, recovery, and validation criteria.
- Added a public hosted Grok MVP ExecPlan covering PRs, CI, Vercel, provider boundaries, quality gates, and public-demo abuse controls.
- Added a self-contained next autonomous execution plan for the first live-AI-capable story module path.
- Added a production Story Studio ExecPlan for replacing the remaining user-facing fixture/demo
  scaffold with live, fail-closed story artifacts and locked states.
- Updated execution plan workspace paths after repo consolidation so future work starts from
  `/Users/hbpheonix/pocketfm`.
- Added the production Story Studio contract and initial live runner, including locked artifact
  states for modules that do not yet have live quality gates.
- Extracted shared story-module input builders so fixture/demo forge output and live Story Studio
  execution use the same module input assembly.
- Replaced the live executor's broad supported-module set with a module-specific quality-gate
  registry that enables live modules only after module-specific gates are added.
- Made `binge-debt-ledger` live-capable through provider prompt builders, quality-gate registry
  support, and Story Studio execution from accepted cold-open variants.
- Made `cliffhanger-futures` live-capable through provider prompt builders, quality-gate registry
  support, and Story Studio execution from accepted cold-open and debt-ledger artifacts.
- Made `trope-mutation-lab` live-capable through a stronger output contract, provider prompt
  builders, quality-gate registry support, and Story Studio execution from accepted live artifacts.
- Added `council-review` as a registered story module with six required council roles, provider
  prompt builders, quality-gate registry support, and Story Studio execution after accepted live
  artifacts.
- Updated live story-state writer decisions so provenance describes the live Story Studio module
  chain instead of the earlier cold-open-only slice.
- Moved the default forge request into a pure application module so production routes can populate
  controls without importing deterministic fixture forge wiring.
- Replaced the production page's deterministic forge plan with locked/live `StoryStudioRun`
  rendering and a server-side `runLiveStudio` action backed by `RunLiveStoryStudio`.
- Updated browser and live AI smoke checks to target the Story Studio UI and `runLiveStudio` action
  instead of the retired cold-open-only route action.
- Added contest brief freshness metadata with retrieved/stale dates, curated-source warnings, and
  route/UI rendering for source freshness.
- Replaced locale-formatted contest freshness dates with stable ISO labels to avoid Svelte SSR/client
  hydration drift.
- Added the story module provider port, fake-provider live executor, JSON repair, schema validation,
  provider provenance, and deterministic prose quality gate for `cold-open-lab`.
- Hardened the live module boundary after review so markdown-fenced JSON can repair once, fixture
  provenance cannot pass as live output, prose gates ignore machine slugs, and live execution is
  restricted to modules with configured quality gates.
- Added an executor-level provider timeout so a hung live provider fails closed instead of blocking
  a module run indefinitely.
- Added a server-side xAI Responses API story-module provider for `grok-4.20-multi-agent` with env
  validation, provider metadata, timeout handling, nested output extraction, and secret-safe tests.
- Added the first server-side live Grok UI path for `cold-open-lab`, including access-code gating,
  per-client demo rate limiting, preserved submitted input, and live module success/failure
  rendering.
- Updated story-state creation so live cold-open runs record their limited provider-backed scope
  instead of carrying the older fixture-only writer decision.
- Hardened the live demo rate limiter to prune expired client buckets and styled failed live Grok
  panel results consistently with other failed modules.
- Hardened live access review findings so denied access-code attempts are rate-limited, successful
  quota is consumed only after request validation, and live output clears when the story seed changes.
- Added `npm run ai:smoke`, an opt-in live AI smoke script for deployed/local URLs that verifies an
  accepted `xai` `cold-open-lab` result without running by default in CI.
- Hardened the live AI smoke script so it uses the SvelteKit action request header, times out hung
  requests, reports transport failures before parsing action envelopes, and exits with clean failure
  messages.
- Hardened deployed live AI smoke requests to send the target deployment as the `Origin` header and
  validate request inputs before posting to the SvelteKit action.
- Hardened live AI smoke entrypoint detection so runtimes without `import.meta.main` do not
  silently skip the deployed smoke and malformed entrypoint metadata fails closed.
- Extended the live AI smoke request timeout beyond the provider timeout so deployed smoke captures
  real provider success/failure instead of aborting early.
- Hardened the live `cold-open-lab.v2` prompt so Grok must produce short audio-readable variant
  sentences, visible payoff paths, and no prose-gate generic writing-advice phrases.
- Added defensive cold-open prompt subject fallback text so malformed blank protagonist input does
  not leak awkward interpolation into provider instructions.
- Kept user-controlled protagonist names out of cold-open system prompts; names stay in the JSON
  input block so adversarial text remains data.
- Proved the public production Grok path with `npm run ai:smoke` against
  `https://pocketfm-contest-forge.vercel.app`, returning accepted `xai`
  `cold-open-lab.v2` output.
- Added root `DESIGN.md` for the colorful Serial Story Studio UI direction and linked it from
  agent instructions.
- Fixed review findings for explicit protagonist handling, unique mechanism validation, and root lockfile hygiene.
- Updated the Svelte workbench to render module run results and fixture-demo provenance.
- Added autonomous work spec for the Story Module Platform.
- Added documentation governance with root and nested `AGENTS.md` files.
- Added prose quality rubric and rejection rules.
- Added active tracking ledger for review findings, product risks, and future story-state tracking.
- Added AI orchestration plan for live AI council behavior and fail-closed provider handling.
- Added lessons learned from the heuristic prototype review.
- Added `npm run verify` as a single core verification command.

## 2026-05-26

- Created isolated SvelteKit app `pocketfm-contest-forge`.
- Added hexagonal folders for contracts, domain, ports, application, adapters, and routes.
- Added contract tests, scoring tests, application use-case tests, and browser smoke test.
- Added initial Pocket FM contest research notes.
- Added deterministic prototype adapter and AI council prompt contract.
- Added interactive Svelte workbench UI.
