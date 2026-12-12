// Created: 2026-05-29 12:20

import { describe, expect, it } from 'vitest';
import { createInitialStoryStudioRun } from '#lib/application/createInitialStoryStudioRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { InMemoryContestResearchRepository } from '#lib/adapters/research/inMemoryContestResearchRepository.js';
import { storyStudioArtifactIds } from '#lib/core/contracts/storyStudioContract.js';
import {
	notShippedStoryStudioSummary,
	storyStudioRunPlan
} from '#lib/core/domain/storyStudioRunPlan.js';

describe('create initial Story Studio run', () => {
	it('returns locked production artifacts without fixture prose', () => {
		const brief = new InMemoryContestResearchRepository().findById(defaultForgeRequest.contestId);

		if (!brief) throw new Error('Expected default contest brief.');

		const run = createInitialStoryStudioRun(brief, new Date('2026-05-29T12:20:00.000Z'));

		expect(run.generationMode).toBe('live-ai');
		expect(run.mode).toBe('production');
		expect(run.artifacts.map((artifact) => artifact.id)).toEqual(storyStudioArtifactIds);
		expect(run.artifacts.every((artifact) => artifact.status === 'locked')).toBe(true);
		expect(run.artifacts.every((artifact) => artifact.result === undefined)).toBe(true);
		expect(run.qualitySummary.locked).toBe(storyStudioArtifactIds.length);
		for (const step of storyStudioRunPlan.filter((item) => item.availability === 'not-shipped')) {
			expect(run.artifacts.find((artifact) => artifact.id === step.id)).toMatchObject({
				status: 'locked',
				availability: 'not-shipped',
				wave: step.wave,
				summary: notShippedStoryStudioSummary(step)
			});
		}
		expect(run.artifacts.find((artifact) => artifact.id === 'cold-open-lab')?.summary).toBe(
			'Cold open lab is waiting for a live Story Studio run.'
		);
		expect(run.contestFreshness).toMatchObject({
			source: 'curated',
			status: 'fresh',
			retrievedAt: '2026-05-29T16:00:00.000Z',
			staleAfter: '2026-06-05T16:00:00.000Z'
		});
	});
});
