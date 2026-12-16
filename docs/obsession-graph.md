<!-- Created: 2026-12-15 -->

# Obsession graph

This ExecPlan covers the live obsession graph. It is the Desire Lattice tool. A writer turns it on
or off with the existing mechanism switch. The other three unshipped tools stay locked.

## Purpose / Big Picture

A writer who selects Desire Lattice gets a live desire graph from the seed and the pinned contest
brief. The graph does not need a cold open. The first wave can run it beside the cold open. If the
provider fails, or the prose gate rejects the graph, that step is failed and the card does not fill
with fixture prose. The steps that have not run stay pending. Drop-off simulator, ear test, and
repeatable ritual still say the live module is not shipped yet.

Open the studio. The obsession graph card waits for a live run instead of saying it is not shipped.
After a successful wave, the card shows each person's want, the punishment for that want, and the
bargain's spoken line, desire, and cost.

## Progress

- [x] Contract, prompt, and fixtures for a seed-and-brief input.
- [x] Quality gate registered before the module.
- [x] Live step in the run plan and in `runSavedStep`.
- [x] Board for the accepted graph.
- [x] Short desire words and faithful quotes when no term survives.
- [x] Desire check ignores identifiers and slugs.
- [x] Displayed fields pass the same prose floor and rubric.
- [x] `npm run verify`.

## Surprises & Discoveries

- Words shorter than five characters, such as love, win, and foe, were deleted before the desire
  check. A seed of "Win her love" and "Love the foe" then rejected every response.
- Walking every string in the output let a variant id of `erasure` satisfy the desire check while
  the wants and bargain desires stayed generic.
- `evaluateProseRubric` reads only `variant.text` when variants exist. The board also shows
  `node.wants`, `node.punishedFor`, `variant.desire`, and `variant.cost`. Those lines were accepted
  without the prose gate.
- The bargain text is already reviewed by the shared live gate. Reviewing it a second time inside
  the module duplicated the rubric issue. The extra pass now covers the other displayed lines.

## Decision Log

- 2026-12-15: The input is the seed plus the pinned brief fields already used by the cold open. There
  is no cold-open field. The module's required story state is protagonist, desire taboo, and contest
  brief. Live story state already has those. It does not require an antagonist.
- 2026-12-15: Register `obsession-graph` in `defaultLiveModuleQualityGateRegistry` before adding it
  to `defaultStoryModules`. The executor refuses a live module with no gate.
- 2026-12-15: Availability in `storyStudioRunPlan` is `live`. Depends-on stays empty. Council still
  waits only on the original four artifacts. A failed graph does not block them.
- 2026-12-15: Desire terms are words of three or more characters from `emotionalPromise` and
  `tabooLever`, minus function words. At least one term must appear as a whole word in a want, a
  bargain sentence, a bargain desire, or the winner rationale. If every seed word is filtered out,
  the graph is accepted only when that prose quotes the emotional promise or the taboo lever.
- 2026-12-15: Identifiers, names, hides, punishments, and costs do not satisfy the desire check.
  Punishments and costs are still prose-gated because the board shows them.
- 2026-12-15: The module calls `evaluateModuleProseQuality` on every displayed line and
  `evaluateProseRubric` on the displayed lines other than the bargain text. The executor still runs
  the shared rubric on the bargain text. A generic phrase such as "add tension" or "engage the
  audience" fails. The gate does not call the provider again.
- 2026-12-15: Direct `module.run` in live mode still fails closed. Production generation goes through
  `LiveModuleExecutor`.

## Outcomes & Retrospective

The obsession graph is a live step on the saved-run wave path. The quality gate rejects a generic
graph, a slug-only desire, a short-seed miss, and displayed prose that fails the shared floor or
rubric. `npm run verify` is the handoff check. The board layout did not change in the review fix, so
the browser smoke was not re-run for that fix.

## Context and Orientation

Story Studio is the SvelteKit app in this repository. A live run is saved, then advanced one wave
at a time. Wave 1 can lease the cold open and the obsession graph together because neither depends
on the other. The quality gate lives in `src/lib/application/liveModuleQualityGates.ts`. The shared
floor and rubric live in `src/lib/core/domain/proseQuality.ts`. The board is
`src/lib/components/story-studio/ObsessionGraphBoard.svelte`.

A displayed line is prose the writer sees on the card. A desire field is a want, a bargain
sentence, a bargain desire, or the winner rationale. An identifier is an `id` or slug.

## Plan of Work

1. Add the module contract, prompt, fixtures, and a failing gate test.
2. Implement the gate, then register the module and the live step.
3. Show the accepted graph on the existing card.
4. After review, keep short desire words, ignore slugs, and run the shared prose gate on the
   displayed fields. Add a test for each.

## Concrete Steps

Working directory: the repository root.

```bash
npm run test:unit -- --run src/lib/story-modules/modules/obsession-graph/module.spec.ts
npm run verify
```

Success for the unit test is a zero exit code. Success for verify is a zero exit code. The browser
smoke is `npm run test:browser` against a dev server, at the desktop and mobile widths already in
`scripts/browser-smoke.mjs`. Run it when the board or the idle card changes.

## Validation and Acceptance

- A seed with no cold open can produce an accepted graph.
- "Win her love" and "Love the foe" can pass when those words appear in a desire field.
- A seed of "To be" and "Or not" passes only when the graph quotes one of those phrases.
- A generic graph whose only seed word is an id is rejected.
- "add tension" in a want, or "engage the audience" in a bargain desire, is rejected.
- A punishment the listener cannot hear cleanly is rejected.
- A provider failure on the saved step is failed, and binge debt, cliffhanger futures, trope
  mutation, and council stay pending.
- Desire Lattice off locks the card and spends no provider call.

## Idempotence and Recovery

Re-running the unit tests does not call a provider or write a run. A failed live step stays failed
until the writer advances again. The lease rules on main still apply. This plan does not change
brief refresh or the shared rubric implementation.

## Artifacts and Notes

- Module: `src/lib/story-modules/modules/obsession-graph/`
- Gate: `src/lib/application/liveModuleQualityGates.ts`
- Runner: `src/lib/application/runLiveStoryStudio.ts`
- Plan data: `src/lib/core/domain/storyStudioRunPlan.ts`
- Board: `src/lib/components/story-studio/ObsessionGraphBoard.svelte`

## Interfaces and Dependencies

`ObsessionGraphInput` is the working title, protagonist, logline, emotional promise, taboo lever,
contest name, contest lane, mandatory elements, and risk tolerance. `ObsessionGraphOutput` is two
to four nodes, one to four bargains, a winner id, and a winner rationale. Each node has a want, a
hide, and a punishment. Each bargain has spoken text, a desire, and a cost.

`evaluateObsessionGraphQuality` is the module floor. `evaluateLiveModuleQuality` still adds the
shared rubric for the bargain text. No new package, database, or provider is required.
