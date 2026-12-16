<!-- Created: 2026-12-15 -->

# Drop-off Simulator

Names the minute a listener leaves an accepted cold open, then rewrites that minute.

Mode rules:

- `fixture` and `demo` may return deterministic fixture output when the input already contains an opening.
- Direct `module.run(..., live)` fails closed instead of returning fixture output.
- Production live execution uses `LiveModuleExecutor`, `buildDropOffSimulatorProviderMessages`,
  `buildDropOffSimulatorProviderInput`, and the `LiveModuleQualityGateRegistry`.
- The live step runs only after an accepted cold open. It names a minute that appears in that opening.
- The demo forge does not run this module, because that path has no accepted cold open.
- Prompt text is owned in `prompts.ts` and versioned by `DROP_OFF_SIMULATOR_PROMPT_VERSION`.

Quality gates:

- opening minute: the named minute appears in the accepted cold open
- the shared prose floor and rubric used by the other live modules
