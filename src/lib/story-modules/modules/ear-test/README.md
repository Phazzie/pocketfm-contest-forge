<!-- Created: 2026-12-15 -->

# Ear Test

Quotes one spoken line from an accepted cold open, then rewrites that line for one breath.

Mode rules:

- `fixture` and `demo` may return deterministic fixture output when the input already contains an opening.
- Direct `module.run(..., live)` fails closed instead of returning fixture output.
- Production live execution uses `LiveModuleExecutor`, `buildEarTestProviderMessages`,
  `buildEarTestProviderInput`, and the `LiveModuleQualityGateRegistry`.
- The live step runs only after an accepted cold open. It quotes a line that occurs in that opening's spoken line.
- The demo forge does not run this module, because that path has no accepted cold open.
- Prompt text is owned in `prompts.ts` and versioned by `EAR_TEST_PROMPT_VERSION`.

Quality gates:

- quoted line: the quoted line occurs in the accepted cold open
- the shared prose floor and rubric used by the other live modules
