// Created: 2026-12-15

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { InMemoryStoryRun } from '#lib/adapters/persistence/inMemoryStoryRun.js';
import { advanceStoryRun } from '#lib/application/advanceStoryRun.js';
import { readSavedStoryRun, startStoryRun } from '#lib/application/startStoryRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import type { ForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import type { AccessQuotaConsumeRequest } from '#lib/core/contracts/accessQuotaContract.js';
import {
	storyStudioArtifactLabels,
	type StoryStudioArtifact,
	type StoryStudioArtifactId
} from '#lib/core/contracts/storyStudioContract.js';
import {
	storyStudioRunPlan,
	type StoryStudioRunPlanStep
} from '#lib/core/domain/storyStudioRunPlan.js';

const now = new Date('2026-12-15T15:00:00.000Z');
const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const budget = { maxRunDurationMs: 285_000, minimumRemainingMs: 70_000 };

describe('advance story run', () => {
	it('saves two ready steps in one wave and does not rerun an accepted step or charge again', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		const calls: StoryStudioArtifactId[] = [];
		const first = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => {
				calls.push(stepId);
				return accepted(stepId, `saved ${stepId}`);
			}
		});

		expect(first.ok).toBe(true);
		if (!first.ok) return;
		expect(first.advancedStepIds).toEqual(['cold-open-lab', 'obsession-graph']);
		expect(calls).toEqual(['cold-open-lab', 'obsession-graph']);

		const second = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => {
				calls.push(stepId);
				return accepted(stepId, `saved ${stepId}`);
			}
		});
		expect(second.ok).toBe(true);
		if (!second.ok) return;
		expect(second.advancedStepIds).toEqual(['binge-debt-ledger', 'drop-off-simulator']);
		expect(second.advancedStepIds).not.toContain('cold-open-lab');
		expect(second.advancedStepIds).not.toContain('obsession-graph');
		expect(calls.filter((id) => id === 'cold-open-lab')).toHaveLength(1);
		expect(await probe(quota)).toMatchObject({ status: 'allowed', requestCount: 2 });
	});

	it('does not overwrite a step when the lease expired before the response arrived', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		let clock = now.getTime();
		const advanced = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => clock,
			leaseMs: 25,
			runStep: async () => {
				clock += 26;
				return accepted('cold-open-lab', 'late cold open that must not land');
			}
		});

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		expect(advanced.advancedStepIds).toEqual([]);
		const coldOpen = advanced.run.steps.find((step) => step.id === 'cold-open-lab');
		expect(coldOpen?.artifact.summary).not.toContain('late cold open');
		expect(coldOpen?.status).not.toBe('accepted');

		const retried = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => clock,
			leaseMs: 120_000,
			runStep: async ({ stepId }) => accepted(stepId, 'retried cold open')
		});
		expect(retried.ok).toBe(true);
		if (!retried.ok) return;
		expect(retried.advancedStepIds).toEqual(['cold-open-lab', 'obsession-graph']);
	});

	it('returns the accepted cold open and the still-pending next step after reload', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => accepted(stepId, 'accepted cold open')
		});
		const reloaded = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null
		});

		expect(reloaded.status).toBe('stored');
		if (reloaded.status !== 'stored') return;
		expect(reloaded.run.steps.find((step) => step.id === 'cold-open-lab')).toMatchObject({
			status: 'accepted',
			artifact: { summary: 'accepted cold open' }
		});
		expect(reloaded.run.steps.find((step) => step.id === 'binge-debt-ledger')?.status).toBe(
			'pending'
		);
	});

	it('does not let two advances call the model for the same step', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		const calls: StoryStudioArtifactId[] = [];
		const advance = () =>
			advanceStoryRun({
				runs,
				runId: started.run.id,
				userId,
				presentedToken: started.cookieToken ?? null,
				budget,
				nowMs: () => now.getTime(),
				createLeaseOwner: () => randomUUID(),
				runStep: async ({ stepId }) => {
					calls.push(stepId);
					return accepted(stepId, 'one cold open');
				}
			});

		await Promise.all([advance(), advance()]);
		expect(calls.filter((id) => id === 'cold-open-lab')).toHaveLength(1);
	});

	it('keeps a deselected live module locked and makes no provider call', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const request = {
			...defaultForgeRequest,
			selectedMechanisms: defaultForgeRequest.selectedMechanisms.filter(
				(id) => id !== 'cold-open-split-test'
			)
		};
		const started = await startFor(quota, runs, request);
		const calls: StoryStudioArtifactId[] = [];
		const advanced = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => {
				calls.push(stepId);
				return accepted(stepId, 'should not run');
			}
		});

		expect(advanced.ok).toBe(true);
		expect(calls).not.toContain('cold-open-lab');
		expect(started.run.steps.find((step) => step.id === 'cold-open-lab')?.status).toBe('locked');
		expect(started.run.steps.find((step) => step.id === 'obsession-graph')?.status).toBe('pending');
	});

	it('continues the next pending step after reload without charging quota', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => accepted(stepId, 'accepted cold open')
		});
		const reloaded = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null
		});
		expect(reloaded.status).toBe('stored');
		const calls: StoryStudioArtifactId[] = [];
		const continued = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => {
				calls.push(stepId);
				return accepted(stepId, 'accepted binge debt');
			}
		});

		expect(continued.ok).toBe(true);
		if (!continued.ok) return;
		expect(calls).toEqual(['binge-debt-ledger', 'drop-off-simulator']);
		expect(continued.advancedStepIds).toEqual(['binge-debt-ledger', 'drop-off-simulator']);
		expect(await probe(quota)).toMatchObject({ status: 'allowed', requestCount: 2 });
	});

	it('stores a failed model result instead of fixture prose', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		const advanced = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => ({
				id: stepId,
				label: storyStudioArtifactLabels[stepId],
				status: 'failed',
				summary: 'provider failed closed',
				issues: [
					{
						code: 'PROVIDER_UNAVAILABLE',
						message: 'The provider returned no story.',
						severity: 'error'
					}
				],
				availability: 'live'
			})
		});

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		const coldOpen = advanced.run.steps.find((step) => step.id === 'cold-open-lab');
		expect(coldOpen?.status).toBe('failed');
		expect(coldOpen?.artifact.summary).toBe('provider failed closed');
		expect(coldOpen?.artifact.result).toBeUndefined();
	});

	it('does not report success when saving the advanced step is unavailable', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startFor(quota, runs, defaultForgeRequest);
		const failingRuns = {
			start: runs.start.bind(runs),
			read: runs.read.bind(runs),
			list: runs.list.bind(runs),
			lease: runs.lease.bind(runs),
			releaseStep: runs.releaseStep.bind(runs),
			delete: runs.delete.bind(runs),
			async saveStep() {
				return { status: 'unavailable' as const, reason: 'store-unreachable' as const };
			}
		};
		const advanced = await advanceStoryRun({
			runs: failingRuns,
			runId: started.runId,
			userId,
			presentedToken: started.cookieToken ?? null,
			budget,
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => accepted(stepId, 'generated prose that was not saved')
		});

		expect(advanced.ok).toBe(false);
		if (advanced.ok) return;
		expect(advanced.failure.error.code).toBe('RUN_STORE_UNAVAILABLE');
		expect(JSON.stringify(advanced.failure)).not.toContain('generated prose that was not saved');
	});

	it('shrinks the wave when the budget can hold only one ready step', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const plan = independentWave(storyStudioRunPlan);
		const started = await startFor(quota, runs, defaultForgeRequest, plan);
		const calls: StoryStudioArtifactId[] = [];
		const advanced = await advanceStoryRun({
			runs,
			runId: started.run.id,
			userId,
			presentedToken: started.cookieToken ?? null,
			plan,
			budget: { maxRunDurationMs: 100_000, minimumRemainingMs: 70_000 },
			nowMs: () => now.getTime(),
			runStep: async ({ stepId }) => {
				calls.push(stepId);
				return accepted(stepId, `saved ${stepId}`);
			}
		});

		expect(advanced.ok).toBe(true);
		if (!advanced.ok) return;
		expect(calls).toEqual(['cold-open-lab']);
		expect(advanced.canContinue).toBe(true);
		expect(advanced.run.steps.find((step) => step.id === 'binge-debt-ledger')?.status).toBe(
			'pending'
		);
	});
});

async function startFor(
	quota: InMemoryAccessQuota,
	runs: InMemoryStoryRun,
	request: ForgeRequest,
	plan?: readonly StoryStudioRunPlanStep[]
) {
	const started = await startStoryRun({
		identity: { status: 'signed-in', userId },
		clientAddress: undefined,
		deniedAttemptKey: 'denied',
		verifyAccessCode: () => undefined,
		quota: { port: quota },
		briefs: { port: new InMemoryContestBriefStore() },
		runs: { port: runs },
		request,
		modelId: 'grok-4.7',
		provider: 'xai',
		submissionKey: randomUUID(),
		...(plan ? { plan } : {}),
		now
	});
	if (!started.ok || !started.exposed) {
		throw new Error(started.ok ? 'missing stored run' : started.failure.error.message);
	}
	return started;
}

function accepted(id: StoryStudioArtifactId, summary: string): StoryStudioArtifact {
	return {
		id,
		label: storyStudioArtifactLabels[id],
		status: 'accepted',
		summary,
		issues: [],
		availability: 'live'
	};
}

function independentWave(plan: readonly StoryStudioRunPlanStep[]): StoryStudioRunPlanStep[] {
	return plan.map((step) => (step.id === 'binge-debt-ledger' ? { ...step, dependsOn: [] } : step));
}

function probe(quota: InMemoryAccessQuota) {
	const request: AccessQuotaConsumeRequest = {
		clientKey: userId,
		idempotencyKey: randomUUID(),
		nowMs: now.getTime(),
		maxRequests: 3,
		windowMs: 3_600_000
	};
	return quota.consume(request);
}
