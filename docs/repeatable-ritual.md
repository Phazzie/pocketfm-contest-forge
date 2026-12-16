<!-- Created: 2026-12-15 -->

# Repeatable ritual

This ExecPlan covers the live repeatable ritual. It is the Serial DNA tool. A writer turns it on or
off with the existing mechanism switch. Council review is unchanged.

## Purpose / Big Picture

A writer who selects Serial DNA gets a live repeatable ritual after an accepted cold open and
accepted endings. When an obsession graph is accepted, the ritual uses that graph. Without an
accepted graph, the ritual still runs from the cold open and the endings and does not invent a
graph. If the cold open or the endings are missing, the step stays locked and makes no provider
call. If the provider fails, or the prose gate rejects the artifact, that step is failed and the
card does not fill with fixture prose. The steps that have not run stay pending.

Open the studio. The repeatable-ritual card waits for a live run instead of saying it is not
shipped. After the cold open and the endings are accepted, the card shows the ritual, the forbidden
variation, the escalation, and the repeatable cue.

## Progress

- [x] Contract, prompt, and fixtures for a ritual from an opening, endings, and an optional graph.
- [x] Failing quality-gate test, then the gate, before the provider path.
- [x] Module registered only after the gate exists.
- [x] Live step in the run plan and in `runSavedStep`.
- [x] Board for the accepted ritual.
- [x] `npm run verify`.
- [x] Browser smoke at desktop and mobile widths.

## Surprises & Discoveries

- Wave 4 already leases trope mutation once cliffhanger futures is accepted. The ritual has the same
  dependency and the same wave, so a wave leases both. A failed ritual does not block council,
  because council still waits only on the original four artifacts.
- The one-shot live run still calls every selected live module in plan order. A trope failure does
  not skip the ritual, because the ritual does not read the trope lab.

## Decision Log

- 2026-12-15: The input is the protagonist name, the accepted winner's spoken line, and the accepted
  ending lines. An accepted obsession graph is copied onto that input only when the graph artifact
  is accepted. The module's required story state is protagonist and contest brief.
- 2026-12-15: Register `repeatable-ritual` in `defaultLiveModuleQualityGateRegistry` before adding it
  to `defaultStoryModules`. The executor refuses a live module with no gate.
- 2026-12-15: Availability in `storyStudioRunPlan` is `live`. Depends-on stays `cold-open-lab` and
  `cliffhanger-futures`. `usesWhenAccepted` stays `obsession-graph`. Council still waits only on the
  original four artifacts. A failed ritual does not block them.
- 2026-12-15: When a graph is present, the ritual, the forbidden variation, the escalation, or the
  cue must name a want, desire, or cost from that graph. When the graph is absent, the provider
  input has no graph field and the prompt says not to invent one.
- 2026-12-15: The module calls `evaluateModuleProseQuality` on the ritual, the forbidden variation,
  the escalation, and the cue. It calls `evaluateProseRubric` on those lines other than the cue. The
  executor still runs the shared rubric on the cue. A generic phrase such as "add tension" fails.
  The gate does not call the provider again.
- 2026-12-15: The demo forge does not run this module. That path has no accepted cold open or
  endings. Direct `module.run` in live mode still fails closed. Production generation goes through
  `LiveModuleExecutor`.
- 2026-12-15: Turning the tool off still uses the Serial DNA mechanism switch.

## Outcomes & Retrospective

The repeatable ritual is a live step on the saved-run wave path. The quality gate rejects a ritual
that ignores an accepted graph, generic advice, and a cue that fails the shared rubric. `npm run
verify` is the handoff check. The idle card no longer says the module is not shipped, so the browser
smoke was run at the desktop and mobile widths in `scripts/browser-smoke.mjs`.

## Context and Orientation

Story Studio is the SvelteKit app in this repository. A live run is saved, then advanced one wave
at a time. The ritual becomes ready when the cold open and cliffhanger futures are accepted. It
shares that wave with trope mutation. The quality gate lives in
`src/lib/application/liveModuleQualityGates.ts`. The shared floor and rubric live in
`src/lib/core/domain/proseQuality.ts`. The board is
`src/lib/components/story-studio/RepeatableRitualBoard.svelte`.

A displayed line is prose the writer sees on the card. The opening is the accepted cold open's
winning spoken line. The endings are the accepted cliffhanger candidate lines. The graph is the
accepted obsession graph's winning desire, cost, and node wants.

## Plan of Work

1. Add the module contract, prompt, fixtures, and a failing gate test.
2. Implement the gate, then register the module and the live step.
3. Show the accepted ritual on the existing card.
4. Leave council review waiting on the original four artifacts.

## Concrete Steps

Working directory: the repository root.

```bash
npm run test:unit -- --run src/lib/story-modules/modules/repeatable-ritual/module.spec.ts
npm run verify
npm run dev -- --host 127.0.0.1 --port 5173
npm run test:browser
```

Success for the unit test is a zero exit code. Success for verify is a zero exit code. Success for
the browser smoke is a zero exit code at both widths, with no console errors.

## Validation and Acceptance

- With an accepted obsession graph, the ritual uses that graph.
- Without an accepted graph, the ritual still runs from the cold open and the endings and does not
  invent the graph.
- With no accepted cold open, or no accepted endings, the step stays locked and makes no provider
  call.
- Serial DNA off locks the card and spends no provider call, even when a cold open and endings
  exist.
- A provider failure on the saved step is failed, and council stays pending.
- The module uses the same prose gate as the modules already on main. A rubric miss is a failed
  artifact. The gate does not call the provider a second time.

## Idempotence and Recovery

Re-running the unit tests does not call a provider or write a run. A failed live step stays failed
until the writer advances again. The lease rules on main still apply. This plan does not change
council review.

## Artifacts and Notes

- Module: `src/lib/story-modules/modules/repeatable-ritual/`
- Gate: `src/lib/application/liveModuleQualityGates.ts`
- Runner: `src/lib/application/runLiveStoryStudio.ts`
- Plan data: `src/lib/core/domain/storyStudioRunPlan.ts`
- Board: `src/lib/components/story-studio/RepeatableRitualBoard.svelte`

## Interfaces and Dependencies

`RepeatableRitualInput` is the protagonist name, the accepted spoken line, the accepted ending
lines, and an optional graph. `RepeatableRitualOutput` is the ritual, the forbidden variation, the
escalation, and one repeatable cue.

`evaluateRepeatableRitualQuality` is the module floor. `evaluateLiveModuleQuality` still adds the
shared rubric for the cue. No new package, database, or provider is required.
