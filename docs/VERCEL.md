<!-- Created: 2026-05-28 03:28 -->

# Vercel Deployment

This repo deploys as a SvelteKit app on Vercel with explicit adapter support.

## Runtime

- Adapter: `@sveltejs/adapter-vercel`
- Function runtime: `nodejs22.x`
- Function max duration: 300 seconds through the SvelteKit Vercel adapter
- Node version: `.nvmrc` and `package.json` both require Node 22
- Install command: `npm ci`
- Build command: `npm run build`

Do not commit `.vercel/`; project linking belongs to the local machine or Vercel Git integration.

Deployment currently needs one of:

- an authenticated local Vercel CLI session from `vercel login`;
- a `VERCEL_TOKEN` passed to the CLI;
- Git integration configured from the Vercel dashboard.

## Environment

Current fixture-demo mode requires no secrets. Live AI work must keep secrets server-side only.

Live provider variables:

- `STORY_AI_PROVIDER=xai` by default. `XAI` is accepted. `anthropic` selects the Anthropic adapter. Any other value fails closed.
- `XAI_API_KEY` when the provider is xAI
- `STORY_AI_MODEL=grok-4.7` for xAI. Leave it empty to use that default. Do not put `xai` in this variable. The Story Studio form can override this with Grok 4.7, Claude Sonnet, or Claude Opus.
- `STORY_AI_REASONING_EFFORT=medium` for xAI
- `ANTHROPIC_API_KEY` when the provider is Anthropic
- `STORY_AI_MODEL` is required for Anthropic when the form does not choose a model. Use `claude-sonnet-5-5`, `claude-opus-5-5`, `sonnet`, or `opus`. The adapter does not invent a model id.
- `STORY_AI_ACCESS_CODE`
- `DATABASE_URL` for the three-runs-per-hour quota and the contest brief versions. Use an ordinary Postgres connection string, including a Neon or Supabase Postgres URL. Leave it unset in CI. The home page still loads from the May 29, 2026 seed, and starting a live run returns unavailable until the URL is set. A remote URL uses TLS. A localhost URL may connect without TLS. The quota statement times out after 5 seconds. The app does not create a hosted database project and does not fetch contest pages.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY`, both set, turn on sign-in. Leave both unset to keep the access code and the client-address quota key. Setting only one fails a live run closed. The anon key stays server-side. The app does not create a hosted Supabase project, does not call Supabase storage, and does not create story-run tables.

Do not expose provider credentials or the Supabase anon key through `PUBLIC_` variables.

The selected adapter calls its provider from server-side code and returns raw model text plus
provider diagnostics. xAI posts to `https://api.x.ai/v1/responses`. Anthropic posts to
`https://api.anthropic.com/v1/messages`. Client components must not import provider creation helpers
or read private env values.

When sign-in is not configured, `STORY_AI_ACCESS_CODE` is enforced before paid provider calls.
Without it, the live Story Studio action returns an unavailable state and does not call a model. A
matching code is compared in constant time. The three-runs-per-hour quota is one row per client in
`access_quota_buckets`. The count increments in the same statement that checks the limit. The
adapter creates that table on first use when the database role can run `CREATE TABLE`. If
`DATABASE_URL` is missing, or the statement fails, the action returns unavailable and does not call
a model. Failed access-code attempts are still limited in process memory. When sign-in is
configured, the same quota row is keyed by the signed-in user id, and a live run does not use the
client address.

The full `runLiveStudio` action can make up to five sequential provider calls when all live
mechanisms are selected. Route code therefore uses a 55-second xAI transport timeout and a
56-second executor timeout per module, keeping the worst-case chain under the configured
300-second Vercel function duration. If a mechanism is not selected, its module stays locked and the
provider call is skipped.

`RunLiveStoryStudio` keeps an additional 285-second application budget with a 70-second minimum
remaining-time check before each provider call. If the chain is already close to the serverless
limit, the next artifact is returned as locked with retry guidance instead of risking a generic
Vercel 504 that would lose the typed failure state.

## Verification

Before merging deployment changes:

1. Run `npm run verify`.
2. Run `npm run build`.
3. Run `VERIFY_UI_SERVER_SCRIPT=preview npm run verify:ui`.
4. Confirm the Vercel preview deployment loads the app.
5. Run `LIVE_AI_SMOKE_URL=https://your-preview-or-production-url.vercel.app npm run deploy:readiness`.
6. After `XAI_API_KEY` and `STORY_AI_ACCESS_CODE` are set in Vercel, run:

```sh
RUN_LIVE_AI_SMOKE=1 LIVE_AI_SMOKE_URL=https://your-preview-or-production-url.vercel.app LIVE_AI_SMOKE_ACCESS_CODE=<your-access-code> LIVE_AI_SMOKE_MODEL=grok-4.7 npm run ai:smoke
```

The smoke submits the server-side `runLiveStudio` action with `storyAiModel`. An unset
`LIVE_AI_SMOKE_MODEL` sends `grok-4.7`. The script expects accepted `live-ai` Story Studio
artifacts from provider `xai` on that model, prints each module latency, and fails if the action
falls back to fixture output, returns a different model, or returns a provider/schema/prose
rejection.

The same proof can be run from GitHub after adding the repository secret
`LIVE_AI_SMOKE_ACCESS_CODE`. Open the `Live AI Smoke` workflow, choose "Run workflow", and provide
the deployed Vercel URL as `live_ai_smoke_url`. The workflow does not store provider credentials; it
only submits the access code to the deployed server-side action.

CI runs the same production-preview UI smoke after `npm run verify` so deployment regressions are caught
before merge.
