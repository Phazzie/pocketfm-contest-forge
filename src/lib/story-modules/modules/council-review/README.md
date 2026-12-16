<!-- Created: 2026-05-26 14:50 -->

# Council Review

Runs six live critique roles against accepted Story Studio artifacts:

- Listener Saboteur
- Trope Criminal
- Debt Auditor
- Voice Actor Ghost
- Contest Judge
- Continuity Keeper

Mode rules:

- `fixture` and `demo` may return deterministic fixture output.
- Direct `module.run(..., live)` fails closed instead of returning fixture output.
- Production live execution uses `LiveModuleExecutor`, `buildCouncilReviewProviderMessages`,
  `buildCouncilReviewProviderInput`, and the `LiveModuleQualityGateRegistry`.
- Prompt text is owned in `prompts.ts` and versioned by `COUNCIL_REVIEW_PROMPT_VERSION`.

Quality gates:

- every required role appears exactly once
- role evidence cites a concrete story, contest, or artifact detail
- each revision move includes a playable action and a concrete story cost
- each risk if ignored starts with `Specific risk:` or `Audience risk:` and names a concrete failure mode
- contest fit stays grounded in accepted artifacts instead of generic writing advice
- the original four accepted artifacts are enough to run council
- an accepted obsession graph, drop-off simulator, ear test, or repeatable ritual is included
- a locked or failed one of those tools is omitted and is not treated as prose
- the ear test and the drop-off simulator stay out when the cold open is not accepted
- the quality gate does not require the new tools and does not call the model again
