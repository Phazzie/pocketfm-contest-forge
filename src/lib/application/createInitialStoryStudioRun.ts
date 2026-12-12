// Created: 2026-05-29 12:20

import type { ContestBrief } from '#lib/core/contracts/contestForgeContract.js';
import {
	createContestFreshnessFromBrief,
	createLockedStoryStudioArtifact,
	storyStudioArtifactLabels,
	summarizeStoryStudioArtifacts,
	type StoryStudioRun
} from '#lib/core/contracts/storyStudioContract.js';
import {
	assembleStoryStudioArtifacts,
	storyStudioRunPlan
} from '#lib/core/domain/storyStudioRunPlan.js';

export function createInitialStoryStudioRun(
	brief: ContestBrief,
	requestedAt = new Date()
): StoryStudioRun {
	const liveArtifacts = storyStudioRunPlan
		.filter((step) => step.availability === 'live')
		.map((step) =>
			createLockedStoryStudioArtifact({
				id: step.id,
				summary: `${storyStudioArtifactLabels[step.id]} is waiting for a live Story Studio run.`,
				nextAction: {
					label: 'Run Story Studio',
					reason: 'This artifact is produced only by the live provider-backed Story Studio path.',
					retryable: true
				}
			})
		);
	const artifacts = assembleStoryStudioArtifacts(liveArtifacts);

	return {
		generationMode: 'live-ai',
		mode: 'production',
		brief,
		requestedAt: requestedAt.toISOString(),
		artifacts,
		qualitySummary: summarizeStoryStudioArtifacts(artifacts),
		contestFreshness: createContestFreshnessFromBrief(brief, requestedAt),
		trackingEvents: []
	};
}
