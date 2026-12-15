// Created: 2026-12-13

import type { ContestBrief } from '#lib/core/contracts/contestForgeContract.js';
import type { ContestBriefModelFields } from '#lib/core/contracts/contestBriefStoreContract.js';
import { createContestFreshnessFromBrief } from '#lib/core/contracts/storyStudioContract.js';

export const contestBriefModelInstruction =
	'Do not invent a deadline or a prize. Use only the applicable rules in this input. When freshness status is stale, do not treat a prize or a deadline as current.';

export function contestBriefModelFields(
	brief: ContestBrief,
	now = new Date()
): ContestBriefModelFields {
	const freshness = createContestFreshnessFromBrief(brief, now);
	const prizeSignal = brief.prizeSignal.trim();
	const applicableRules: ContestBriefModelFields['applicableRules'] = {
		formatSignal: brief.formatSignal,
		promptPressure: brief.promptPressure,
		mandatoryElements: [...brief.mandatoryElements],
		judgingSignals: [...brief.judgingSignals]
	};

	if (prizeSignal) applicableRules.prizeSignal = prizeSignal;

	return {
		contestBriefVersionId: brief.versionId,
		applicableRules,
		sourceConfidence: brief.evidence.map((item) => ({
			sourceName: item.sourceName,
			confidence: item.confidence
		})),
		freshness: {
			source: freshness.source,
			status: freshness.status,
			retrievedAt: freshness.retrievedAt ?? null,
			staleAfter: freshness.staleAfter ?? null,
			warning: freshness.warning ?? null,
			instruction: contestBriefModelInstruction
		}
	};
}
