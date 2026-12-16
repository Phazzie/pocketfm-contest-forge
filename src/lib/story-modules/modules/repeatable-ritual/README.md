<!-- Created: 2026-12-15 -->

# Repeatable Ritual

Installs one signature ritual from an accepted cold open and accepted endings. When an obsession graph is accepted, the ritual uses that graph. When it is not, the ritual still runs and does not invent a graph.

Mode rules:

- `fixture` and `demo` may return deterministic fixture output when the input already contains an opening and endings.
- Direct `module.run(..., live)` fails closed instead of returning fixture output.
- Production live execution uses `LiveModuleExecutor`, `buildRepeatableRitualProviderMessages`,
  `buildRepeatableRitualProviderInput`, and the `LiveModuleQualityGateRegistry`.
- The live step runs only after an accepted cold open and accepted endings.
- The demo forge does not run this module, because that path has no accepted cold open or endings.
- Prompt text is owned in `prompts.ts` and versioned by `REPEATABLE_RITUAL_PROMPT_VERSION`.

Quality gates:

- an accepted graph must show up in the ritual
- a missing graph is not invented
- the shared prose floor and rubric used by the other live modules
