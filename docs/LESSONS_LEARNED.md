<!-- Created: 2026-05-26 06:16 -->

# Lessons Learned

## Heuristic Creative Fallbacks Are Harmful

For this product, heuristic creative output is worse than no output. It can look structured while lacking real taste, novelty, or contest judgment.

Decision: deterministic story intelligence is allowed for tests, fixtures, and clearly labeled demos only. Production creative generation must use live AI or fail closed.

## Architecture Was Useful But Not Sufficient

The hexagonal split made the deterministic adapter replaceable, but the product experience still needs to be AI-first. A clean port is not the same as the correct default behavior.

Decision: future work should make `StoryIntelligencePort` production implementations live AI adapters and reserve deterministic adapters for non-production paths.

## Prose Needs Explicit Quality Gates

Passing tests does not prove good prose. Writing tools need taste checks, rejection criteria, and story-state tracking.

Decision: use `docs/PROSE_QUALITY.md` and AI council roles as gates before presenting creative recommendations as serious output.

## Prompts Must Mirror Acceptance Gates

Live Grok can reach the app and still produce output that should be rejected. Prompt instructions
need to name the same concrete constraints that validators enforce: audio-readable sentence length,
payoff paths, specific costs, and forbidden generic craft phrases.

Decision: version provider prompts when prose-gate failures reveal missing constraints, and keep
prompt wording aligned with the deterministic floor instead of loosening the gate.

## Track Review Findings Immediately

The review caught issues that were not visible in green tests: nonsensical default prose, duplicate mechanism validation, and platform-specific install metadata.

Decision: review findings go into `docs/TRACKING.md` until fixed and tested.

## Modules Need Runtime Schemas, Not Just Types

The old mechanism list was easy to extend but hard to govern. TypeScript alone cannot protect provider output, prompt drift, or malformed AI JSON.

Decision: every story module owns Zod input/output schemas, prompt versions, quality gates, provenance, and tracking events.

## A Brief Version Is an Id, Not a Sentence

The stored contest version was the format sentence. That string cannot tell a later refresh which brief a run used, and it does not tell the model whether the rules are stale. A hardcoded antagonist also leaked one crown story into every live genre.

Decision: seed the May 29, 2026 briefs as version `seed-2026-05-29`. Pin that id through a port before a live model call. Put the applicable rules, source confidence, and freshness in the model input, and tell the model not to invent a deadline or a prize. Live story state may carry seed facts and accepted module output. An unknown stays unknown.

## A Serverless Rate Limit Has to Leave the Process

An in-memory three-runs-per-hour cap resets whenever a new serverless instance handles the request, so a writer can exceed the cap by landing on a cold instance. The cap has to live in Postgres, behind a port, with the count checked and incremented in one statement. The page still has to render when that database is not configured, and the live action has to fail closed instead of calling the model.

Decision: `AccessQuotaPort` owns the quota. The Postgres adapter is the only SQL. Tests use an in-memory double. A missing `DATABASE_URL` returns unavailable and does not start a live run.

## A Signed-In Quota Key Must Not Fall Back to the Address

The hourly quota used the client address. Once sign-in is configured, a missing session has to stop the live run. Charging the address instead would give a signed-out writer a separate three-run bucket and would hide a broken session.

Decision: `IdentityPort` returns a user id, or it says login is unconfigured, misconfigured, signed out, or unavailable. Only the unconfigured state keeps the access code and the address. The Supabase Auth adapter is the only module that talks to Supabase Auth. Story storage stays ordinary Postgres and is not part of the login slice.

## A Failed Fetch Is Not a New Brief

A refresh that cannot read the official page, or that reads a page which does not contain the claimed sentence, has nothing new to publish. Replacing the seed with a guessed prize or a guessed deadline would look like research. Filing text a person already has is a different act from fetching it.

Decision: fetch only an allowlisted official Pocket FM page. Add a version only when the claim quotes text from that page. On failure, keep the previous brief, label it stale, and record the failure. A filed URL, date, and official text become a version labeled `filing`, not `live-research`. A saved run keeps the brief it pinned.

## Scaffolding Prevents Architecture Drift

Copying a module by hand invites missing prompts, fixtures, docs, or fail-closed behavior.

Decision: new story modules should start with `npm run scaffold:module -- --id <module-id> --category <category>` and then be edited into a real module before registration.
