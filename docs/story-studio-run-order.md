<!-- Created: 2026-12-12 -->

# Story Studio run order

## Purpose / Big Picture

A writer can see the full Story Studio run order before the four unwired tools exist. Cold open,
promise ledger, ending market, trope lab, and council review still generate as they do now. Drop-off
simulator, obsession graph, ear test, and repeatable ritual stay on the board as locked cards that
say the live module is not shipped yet. Selecting those buttons does not call a model and does not
invent fixture prose.

Open the studio. The artifact runway lists nine steps in wave order. The four unshipped cards use a
blue "not shipped" stamp. The five live cards stay gold while they are waiting for a run.

## Progress

- [x] Declare the wave order, dependencies, and which steps are live.
- [x] Return not-shipped cards from the initial run and the live runner.
- [x] Keep the five live modules on their current provider path.
- [x] Show the cards in the studio board.
- [x] Run `npm run verify` and the browser smoke.

## Surprises & Discoveries

- The local checkout was one commit behind `origin/main`. Slice 2 branches from `1cee08e`, the merge
  of PR 36.
- The artifact runway was a fixed five-column grid. Nine steps need a wrapping track so the labels
  do not collapse.

## Decision Log

- The run order lives in `src/lib/core/domain/storyStudioRunPlan.ts`. The contract owns the artifact
  ids. A test keeps the two lists in the same order.
- Unshipped steps are not story modules. They are not registered, and they have no prompts.
- Council review still waits only on cold open, binge debt ledger, cliffhanger futures, and trope
  mutation lab. A not-shipped card cannot block it.
- Not-shipped cards are always present, including when the button is off, so the declared order
  stays visible. Turning a button on does not generate that module.
- The card sentence is domain copy: "The live drop-off simulator is not shipped yet." The same
  pattern is used for obsession graph, ear test, and repeatable ritual.
- Drop-off simulator reads a minute in the accepted cold open. Ear test reads only a spoken line
  from that opening. Repeatable ritual uses the obsession graph when that graph was accepted. Those
  rules are data on the plan. This slice does not enforce them with a model call.

## Outcomes & Retrospective

The studio shows the nine-step order and still runs only the five live modules. Later slices can add
a module by replacing its `not-shipped` step after that module's quality gate exists.

## Context and Orientation

Story Studio is the SvelteKit app in this repository. A run today is one server request. It calls
the provider once per selected live module, in order: cold open, binge debt ledger, cliffhanger
futures, trope mutation lab, council review. Deselected live modules return locked artifacts and
spend no provider call.

The four buttons already exist in the mechanism picker: Drop-off simulator
(`retention-black-box`), Obsession graph (`desire-lattice`), Ear test (`audio-mouthfeel`), and
Repeatable ritual (`serial-dna`). Before this slice, selecting them changed nothing on the board.

A wave is a group of steps that can run once their dependencies are accepted. This slice declares
the waves. It does not advance one wave per request. That remains a later slice.

## Plan of Work

1. Add the plan and tests in `src/lib/core/domain/storyStudioRunPlan.ts`.
2. Add the four artifact ids to `src/lib/core/contracts/storyStudioContract.ts`.
3. Assemble every Story Studio response in plan order from `createInitialStoryStudioRun` and
   `RunLiveStoryStudio`.
4. Render availability and wave in `LiveRunPanel.svelte`.
5. Record the change in the changelog, architecture note, and AI orchestration note.

## Concrete Steps

Working directory: the repository root.

```bash
npm run test:unit -- --run src/lib/core/domain/storyStudioRunPlan.spec.ts
npm run verify
npm run dev -- --host 127.0.0.1 --port 5173
npm run test:browser
```

Success for the unit test is the nine-step order and the four exact card sentences. Success for
verify is a zero exit code. Success for the browser is a smoke result with no console errors and
the four sentences visible on the idle studio.

## Validation and Acceptance

- Provider calls for a full live run remain `cold-open-lab`, `binge-debt-ledger`,
  `cliffhanger-futures`, `trope-mutation-lab`, `council-review`.
- The council prompt does not include the four unshipped ids.
- Each unshipped card is locked, has no result and no provenance, and its summary is one of:
  "The live drop-off simulator is not shipped yet.", "The live obsession graph is not shipped yet.",
  "The live ear test is not shipped yet.", or "The live repeatable ritual is not shipped yet."
- The idle page shows those sentences before a live run.

## Idempotence and Recovery

The plan is static data. Re-running the tests does not write a run or call a provider. If a later
edit reorders the contract ids without the plan, `storyStudioRunPlan.spec.ts` fails.

## Artifacts and Notes

- Plan: `src/lib/core/domain/storyStudioRunPlan.ts`
- Contract ids: `src/lib/core/contracts/storyStudioContract.ts`
- Runner: `src/lib/application/runLiveStoryStudio.ts`
- Idle run: `src/lib/application/createInitialStoryStudioRun.ts`
- Board: `src/lib/components/story-studio/LiveRunPanel.svelte`

## Interfaces and Dependencies

`StoryStudioRunPlanStep` carries `id`, `mechanismId`, `wave`, `dependsOn`, `usesWhenAccepted`,
`availability`, and an optional `readLimit`. `availability` is `live` or `not-shipped`.

`assembleStoryStudioArtifacts` takes the five live artifacts and returns all nine in plan order.
Not-shipped steps are created there. They are not passed to council review.

No new package, database, login, or story-module folder is part of this slice.
