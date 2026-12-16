// Created: 2026-12-15

import { describe, expect, it } from 'vitest';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import type { ForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';
import { storyStudioRunPlan } from '#lib/core/domain/storyStudioRunPlan.js';
import {
	createInitialStoryRunSteps,
	hashStoryRunCookieToken,
	readyStoryRunStepIds,
	storyRunAllowsViewer,
	storyRunStatusFromSteps,
	storyRunWaveLimit,
	toStoryStudioRun,
	type SavedStoryRun
} from './storyRunContract';

function seedBrief() {
	const brief = contestBriefs[0];
	if (!brief) throw new Error('Contest brief seed is missing.');
	return brief;
}

describe('story run contract', () => {
	it('locks unshipped and deselected steps and leaves selected live steps pending', () => {
		const request = requestWithout('cold-open-split-test');
		const steps = createInitialStoryRunSteps(request, storyStudioRunPlan);
		const byId = new Map(steps.map((step) => [step.id, step]));

		expect(byId.get('obsession-graph')).toMatchObject({
			status: 'pending',
			artifact: { availability: 'live', status: 'locked' }
		});
		expect(byId.get('drop-off-simulator')?.status).toBe('locked');
		expect(byId.get('ear-test')?.status).toBe('locked');
		expect(byId.get('repeatable-ritual')?.status).toBe('locked');
		expect(byId.get('cold-open-lab')).toMatchObject({
			status: 'locked',
			artifact: { availability: 'live', status: 'locked' }
		});
		expect(byId.get('binge-debt-ledger')?.status).toBe('locked');
		expect(byId.get('binge-debt-ledger')?.artifact.summary).toContain('Cold open lab');
		expect(byId.get('cliffhanger-futures')?.status).toBe('locked');
		expect(byId.get('council-review')?.status).toBe('locked');
		expect(byId.get('cold-open-lab')?.artifact.provenance).toBeUndefined();
	});

	it('treats only pending live steps with accepted dependencies as ready', () => {
		const steps = createInitialStoryRunSteps(defaultForgeRequest, storyStudioRunPlan);
		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan)).toEqual([
			'cold-open-lab',
			'obsession-graph'
		]);

		const coldOpen = steps.find((step) => step.id === 'cold-open-lab');
		if (!coldOpen) throw new Error('missing cold open');
		coldOpen.status = 'accepted';
		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan)).toEqual([
			'obsession-graph',
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test'
		]);

		const graph = steps.find((step) => step.id === 'obsession-graph');
		if (!graph) throw new Error('missing obsession graph');
		graph.status = 'accepted';
		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan)).toEqual([
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test'
		]);

		const binge = steps.find((step) => step.id === 'binge-debt-ledger');
		if (!binge) throw new Error('missing binge debt');
		binge.status = 'running';
		binge.leaseExpiresAtMs = 1_000;
		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan, 1_000)).toEqual([
			'binge-debt-ledger',
			'drop-off-simulator',
			'ear-test'
		]);
		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan, 999)).toEqual([
			'drop-off-simulator',
			'ear-test'
		]);
	});

	it('can lease two ready steps when neither is waiting on the other', () => {
		const steps = createInitialStoryRunSteps(defaultForgeRequest, storyStudioRunPlan);

		expect(readyStoryRunStepIds(sampleRun(steps), storyStudioRunPlan)).toEqual([
			'cold-open-lab',
			'obsession-graph'
		]);
	});

	it('starts a wave at two steps and shrinks when the request budget cannot hold both', () => {
		expect(
			storyRunWaveLimit({ readyCount: 2, remainingMs: 140_000, minimumRemainingMs: 70_000 })
		).toBe(2);
		expect(
			storyRunWaveLimit({ readyCount: 2, remainingMs: 100_000, minimumRemainingMs: 70_000 })
		).toBe(1);
		expect(
			storyRunWaveLimit({ readyCount: 2, remainingMs: 69_000, minimumRemainingMs: 70_000 })
		).toBe(0);
	});

	it('allows the owning user id and, with login unset, only the cookie token', () => {
		const hash = hashStoryRunCookieToken('token-1');

		expect(
			storyRunAllowsViewer({
				ownerUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
				cookieTokenHash: hash,
				userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
				presentedToken: null
			})
		).toBe(true);
		expect(
			storyRunAllowsViewer({
				ownerUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
				cookieTokenHash: hash,
				userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
				presentedToken: 'token-1'
			})
		).toBe(false);
		expect(
			storyRunAllowsViewer({
				ownerUserId: null,
				cookieTokenHash: hash,
				userId: null,
				presentedToken: 'token-1'
			})
		).toBe(true);
		expect(
			storyRunAllowsViewer({
				ownerUserId: null,
				cookieTokenHash: hash,
				userId: null,
				presentedToken: null
			})
		).toBe(false);
		expect(storyRunAllowsViewer).not.toHaveProperty('clientAddress');
	});

	it('shows the pinned brief version, including when that version is stale', () => {
		const run = sampleRun(createInitialStoryRunSteps(defaultForgeRequest, storyStudioRunPlan));
		const studio = toStoryStudioRun(run, new Date('2026-12-15T00:00:00.000Z'));

		expect(studio.pinnedBriefVersionId).toBe(seedBrief().versionId);
		expect(studio.brief.versionId).toBe(seedBrief().versionId);
		expect(studio.contestFreshness.status).toBe('stale');
		expect(studio.artifacts).toHaveLength(storyStudioRunPlan.length);
	});

	it('marks a run complete only when every unlocked step is accepted', () => {
		const steps = createInitialStoryRunSteps(defaultForgeRequest, storyStudioRunPlan).map((step) =>
			step.status === 'locked' ? step : { ...step, status: 'accepted' as const }
		);

		expect(storyRunStatusFromSteps(steps)).toBe('complete');
	});
});

function requestWithout(mechanism: ForgeRequest['selectedMechanisms'][number]): ForgeRequest {
	return {
		...defaultForgeRequest,
		selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter((id) => id !== mechanism)
	};
}

function sampleRun(steps: SavedStoryRun['steps']): SavedStoryRun {
	return {
		id: 'run-1',
		submissionKey: 'submission-1',
		ownerUserId: null,
		cookieTokenHash: null,
		modelId: 'grok-4.7',
		provider: 'xai',
		pinnedBriefVersionId: seedBrief().versionId,
		brief: seedBrief(),
		request: defaultForgeRequest,
		status: 'started',
		createdAt: '2026-12-15T15:00:00.000Z',
		steps
	};
}
