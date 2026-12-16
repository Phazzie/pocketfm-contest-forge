<!-- Created: 2026-12-15 -->

# Ear test

This ExecPlan covers the live ear test. It is the Audio Mouthfeel tool. A writer turns it on or off
with the existing mechanism switch. Repeatable ritual stays locked.

## Purpose / Big Picture

A writer who selects Audio Mouthfeel gets a live ear test only after an accepted cold open. The
artifact quotes a spoken line that occurs in that opening. If the cold open is off, or no cold open
is accepted, the step stays locked and makes no provider call. If the provider fails, or the prose
gate rejects the artifact, that step is failed and the card does not fill with fixture prose. The
steps that have not run stay pending.

Open the studio. The ear-test card waits for a live run instead of saying it is not shipped. After
the cold open is accepted, the card shows the quoted line, the reason, and the one-breath rewrite.

## Progress

- [x] Contract, prompt, and fixtures for an accepted spoken line.
- [x] Failing quality-gate test, then the gate, before the provider path.
- [x] Module registered only after the gate exists.
- [x] Live step in the run plan and in `runSavedStep`.
- [x] Board for the accepted ear test.
- [x] `npm run verify`.
- [x] Browser smoke at desktop and mobile widths.

## Surprises & Discoveries

- Wave 2 already leases the promise ledger and the drop-off simulator. The ear test is also ready
  once the cold open is accepted, and a wave still leases two steps. The ear test therefore runs on
  the next wave, beside cliffhanger futures. A failed ear test does not block that cliffhanger.
- The ear test reads only the winner's spoken line. The first-minute question is not part of the
  opening it may quote.

## Decision Log

- 2026-12-15: The input is the protagonist name plus the accepted winner's spoken line. The
  first-minute question is not included. The module's required story state is protagonist and
  contest brief.
- 2026-12-15: Register `ear-test` in `defaultLiveModuleQualityGateRegistry` before adding it to
  `defaultStoryModules`. The executor refuses a live module with no gate.
- 2026-12-15: Availability in `storyStudioRunPlan` is `live`. Depends-on stays `cold-open-lab`. Read
  limit stays `cold-open-spoken-line`. Council still waits only on the original four artifacts. A
  failed ear test does not block them.
- 2026-12-15: `quotedLine` must occur in the accepted spoken line. A paraphrase is rejected.
  Whitespace and case do not change the quote. An id or slug does not count.
- 2026-12-15: The module calls `evaluateModuleProseQuality` on the quoted line, the reason, and the
  spoken rewrite. It calls `evaluateProseRubric` on the displayed lines other than the rewrite. The
  executor still runs the shared rubric on the rewrite. A generic phrase such as "add tension"
  fails. The gate does not call the provider again.
- 2026-12-15: The demo forge does not run this module. That path has no accepted cold open. Direct
  `module.run` in live mode still fails closed. Production generation goes through
  `LiveModuleExecutor`.
- 2026-12-15: Turning the tool off still uses the Audio Mouthfeel mechanism switch.

## Outcomes & Retrospective

The ear test is a live step on the saved-run wave path. The quality gate rejects a quoted line that
does not occur in the accepted cold open, a question that is not in the spoken line, a slug-only
quote, generic advice, and a rewrite that fails the shared rubric. `npm run verify` is the handoff
check. The idle card no longer says the module is not shipped, so the browser smoke was run at the
desktop and mobile widths in `scripts/browser-smoke.mjs`.

## Context and Orientation

Story Studio is the SvelteKit app in this repository. A live run is saved, then advanced one wave
at a time. Wave 1 can lease the cold open and the obsession graph together. Wave 2 can lease the
promise ledger and the drop-off simulator together, after the cold open is accepted. The ear test
is ready then too, and it runs when a later wave has room. The quality gate lives in
`src/lib/application/liveModuleQualityGates.ts`. The shared floor and rubric live in
`src/lib/core/domain/proseQuality.ts`. The board is
`src/lib/components/story-studio/EarTestBoard.svelte`.

A displayed line is prose the writer sees on the card. The opening is the accepted cold open's
winning spoken line. A quote is that line, or a span of it, copied into `quotedLine`.

## Plan of Work

1. Add the module contract, prompt, fixtures, and a failing gate test.
2. Implement the gate, then register the module and the live step.
3. Show the accepted ear test on the existing card.
4. Keep repeatable ritual unshipped.

## Concrete Steps

Working directory: the repository root.

```bash
npm run test:unit -- --run src/lib/story-modules/modules/ear-test/module.spec.ts
npm run verify
npm run dev -- --host 127.0.0.1 --port 5173
npm run test:browser
```

Success for the unit test is a zero exit code. Success for verify is a zero exit code. Success for
the browser smoke is a zero exit code at both widths, with no console errors.

## Validation and Acceptance

- With no accepted cold open, the ear test stays locked and makes no provider call.
- Cold open off locks the card and spends no provider call.
- Audio Mouthfeel off locks the card and spends no provider call, even when a cold open exists.
- The artifact quotes a line that occurs in the accepted cold open.
- A line that is not in that opening is a failed artifact.
- A provider failure on the saved step is failed, and trope mutation and council stay pending.
- The module uses the same prose gate as the modules already on main. A rubric miss is a failed
  artifact. The gate does not call the provider a second time.

## Idempotence and Recovery

Re-running the unit tests does not call a provider or write a run. A failed live step stays failed
until the writer advances again. The lease rules on main still apply. This plan does not change the
obsession graph, the drop-off simulator, or the repeatable ritual.

## Artifacts and Notes

- Module: `src/lib/story-modules/modules/ear-test/`
- Gate: `src/lib/application/liveModuleQualityGates.ts`
- Runner: `src/lib/application/runLiveStoryStudio.ts`
- Plan data: `src/lib/core/domain/storyStudioRunPlan.ts`
- Board: `src/lib/components/story-studio/EarTestBoard.svelte`

## Interfaces and Dependencies

`EarTestInput` is the protagonist name and the accepted spoken line. `EarTestOutput` is the quoted
line, the reason, and one spoken rewrite.

`evaluateEarTestQuality` is the module floor. `evaluateLiveModuleQuality` still adds the shared
rubric for the rewrite. No new package, database, or provider is required.
