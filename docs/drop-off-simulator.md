<!-- Created: 2026-12-15 -->

# Drop-off simulator

This ExecPlan covers the live drop-off simulator. It is the Retention Black Box tool. A writer turns
it on or off with the existing mechanism switch. Ear test and repeatable ritual stay locked.

## Purpose / Big Picture

A writer who selects Retention Black Box gets a live drop-off only after an accepted cold open. The
artifact names a minute that appears in that opening. If the opening names no minute, the named
minute is the first minute, because a cold open is that minute. If the cold open is off, or no cold
open is accepted, the step stays locked and makes no provider call. If the provider fails, or the
prose gate rejects the artifact, that step is failed and the card does not fill with fixture prose.
The steps that have not run stay pending.

Open the studio. The drop-off card waits for a live run instead of saying it is not shipped. After
the cold open is accepted, the card shows the minute, the sentence before the drop, the reason, and
the replacement beat.

## Progress

- [x] Contract, prompt, and fixtures for an accepted-opening input.
- [x] Failing quality-gate test, then the gate, before the provider path.
- [x] Module registered only after the gate exists.
- [x] Live step in the run plan and in `runSavedStep`.
- [x] Board for the accepted drop-off.
- [x] `npm run verify`.
- [x] Browser smoke at desktop and mobile widths.

## Surprises & Discoveries

- The accepted cold-open fixtures do not contain the word "minute". A cold open is still the first
  minute of the episode, so an opening with no minute word can name "the first minute".
- Wave 2 can lease the promise ledger and the drop-off together. Both wait only on the cold open.
  Cliffhanger futures stays pending until the next wave, even when the ledger is accepted in the
  same wave as a failed drop-off.

## Decision Log

- 2026-12-15: The input is the protagonist name plus the accepted winner's spoken line and
  first-minute question. There is no seed-wide story field. The module's required story state is
  protagonist and contest brief.
- 2026-12-15: Register `drop-off-simulator` in `defaultLiveModuleQualityGateRegistry` before adding
  it to `defaultStoryModules`. The executor refuses a live module with no gate.
- 2026-12-15: Availability in `storyStudioRunPlan` is `live`. Depends-on stays `cold-open-lab`.
  Read limit stays `cold-open-minute`. Council still waits only on the original four artifacts. A
  failed drop-off does not block them.
- 2026-12-15: A named minute must appear in the opening. "minute 3" and "minute three" are the same
  minute. "the first minute" is minute 1. If the opening names no minute, minute 1 is allowed. An
  id or slug does not count.
- 2026-12-15: `precedingSentence` must occur in the accepted opening. A matching minute does not
  accept an invented or paraphrased sentence. Whitespace and case do not change the quote.
- 2026-12-15: The module calls `evaluateModuleProseQuality` on the minute, the preceding sentence,
  the reason, and the replacement. It calls `evaluateProseRubric` on the displayed lines other than
  the replacement. The executor still runs the shared rubric on the replacement. A generic phrase
  such as "add tension" fails. The gate does not call the provider again.
- 2026-12-15: The demo forge does not run this module. That path has no accepted cold open. Direct
  `module.run` in live mode still fails closed. Production generation goes through
  `LiveModuleExecutor`.
- 2026-12-15: Turning the tool off still uses the Retention Black Box mechanism switch.

## Outcomes & Retrospective

The drop-off simulator is a live step on the saved-run wave path. The quality gate rejects a minute
that is not in the opening, a preceding sentence that does not occur in that opening, a slug-only
minute, generic advice, and a replacement that fails the shared rubric. `npm run verify` is the handoff check. The idle card no longer says the module is
not shipped, so the browser smoke was run at the desktop and mobile widths in
`scripts/browser-smoke.mjs`.

## Context and Orientation

Story Studio is the SvelteKit app in this repository. A live run is saved, then advanced one wave
at a time. Wave 1 can lease the cold open and the obsession graph together. Wave 2 can lease the
promise ledger and the drop-off simulator together, after the cold open is accepted. The quality
gate lives in `src/lib/application/liveModuleQualityGates.ts`. The shared floor and rubric live in
`src/lib/core/domain/proseQuality.ts`. The board is
`src/lib/components/story-studio/DropOffBoard.svelte`.

A displayed line is prose the writer sees on the card. The opening is the accepted cold open's
winning spoken line plus its first-minute question. A minute mention is a phrase such as
"minute 3" or "the first minute".

## Plan of Work

1. Add the module contract, prompt, fixtures, and a failing gate test.
2. Implement the gate, then register the module and the live step.
3. Show the accepted drop-off on the existing card.
4. Keep ear test and repeatable ritual unshipped.

## Concrete Steps

Working directory: the repository root.

```bash
npm run test:unit -- --run src/lib/story-modules/modules/drop-off-simulator/module.spec.ts
npm run verify
npm run dev -- --host 127.0.0.1 --port 5173
npm run test:browser
```

Success for the unit test is a zero exit code. Success for verify is a zero exit code. Success for
the browser smoke is a zero exit code at both widths, with no console errors.

## Validation and Acceptance

- With no accepted cold open, the drop-off simulator stays locked and makes no provider call.
- Cold open off locks the card and spends no provider call.
- Retention Black Box off locks the card and spends no provider call, even when a cold open exists.
- The artifact names a minute that appears in the accepted cold open.
- The preceding sentence occurs in that opening. A paraphrase is a failed artifact.
- A provider failure on the saved step is failed, and cliffhanger futures, trope mutation, and
  council stay pending.
- The module uses the same prose gate as the modules already on main. A rubric miss is a failed
  artifact. The gate does not call the provider a second time.

## Idempotence and Recovery

Re-running the unit tests does not call a provider or write a run. A failed live step stays failed
until the writer advances again. The lease rules on main still apply. This plan does not change the
obsession graph, the ear test, or the repeatable ritual.

## Artifacts and Notes

- Module: `src/lib/story-modules/modules/drop-off-simulator/`
- Gate: `src/lib/application/liveModuleQualityGates.ts`
- Runner: `src/lib/application/runLiveStoryStudio.ts`
- Plan data: `src/lib/core/domain/storyStudioRunPlan.ts`
- Board: `src/lib/components/story-studio/DropOffBoard.svelte`

## Interfaces and Dependencies

`DropOffSimulatorInput` is the protagonist name and the accepted opening. `DropOffSimulatorOutput`
is the named minute, the preceding sentence, the reason, and one replacement variant.

`evaluateDropOffSimulatorQuality` is the module floor. `evaluateLiveModuleQuality` still adds the
shared rubric for the replacement text. No new package, database, or provider is required.
