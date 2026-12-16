<!-- Created: 2026-12-15 -->

# Obsession Graph

Turns the seed's desire and taboo into a speakable graph of incompatible hungers.

Mode rules:

- `fixture` and `demo` may return deterministic fixture output.
- Direct `module.run(..., live)` fails closed instead of returning fixture output.
- Production live execution uses `LiveModuleExecutor`, `buildObsessionGraphProviderMessages`,
  `buildObsessionGraphProviderInput`, and the `LiveModuleQualityGateRegistry`.
- The live step needs the seed and the pinned brief. It does not read a cold open.
- Prompt text is owned in `prompts.ts` and versioned by `OBSESSION_GRAPH_PROMPT_VERSION`.

Quality gates:

- seed desire: the graph must name a hunger from the seed's emotional promise or taboo lever
- the shared prose floor and rubric used by the other live modules
