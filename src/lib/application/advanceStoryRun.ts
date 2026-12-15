// Created: 2026-12-15

import { randomUUID } from 'node:crypto';
import { writerRunFailure } from '#lib/application/startStoryRun.js';
import {
	readyStoryRunStepIds,
	storyRunHasReadyStep,
	storyRunWaveLimit,
	toStoryStudioRun,
	type SavedStoryRun,
	type StoryRunWaveBudget
} from '#lib/core/contracts/storyRunContract.js';
import {
	storyStudioArtifactLabels,
	type StoryStudioArtifact,
	type StoryStudioArtifactId,
	type StoryStudioResponse,
	type StoryStudioRun
} from '#lib/core/contracts/storyStudioContract.js';
import {
	storyStudioRunPlan,
	type StoryStudioRunPlanStep
} from '#lib/core/domain/storyStudioRunPlan.js';
import type { StoryRunPort } from '#lib/core/ports/storyRunPort.js';

type LiveRunFailure = Extract<StoryStudioResponse, { success: false }>;

export interface AdvanceStoryRunResultOk {
	ok: true;
	run: SavedStoryRun;
	studio: StoryStudioRun;
	advancedStepIds: StoryStudioArtifactId[];
	canContinue: boolean;
	chain: boolean;
}

export type AdvanceStoryRunResult =
	| AdvanceStoryRunResultOk
	| { ok: false; failure: LiveRunFailure; run?: SavedStoryRun };

export async function advanceStoryRun(input: {
	runs: StoryRunPort;
	runId: string;
	userId: string | null;
	presentedToken: string | null;
	plan?: readonly StoryStudioRunPlanStep[];
	budget: Pick<StoryRunWaveBudget, 'maxRunDurationMs' | 'minimumRemainingMs'>;
	nowMs?: () => number;
	leaseMs?: number;
	createLeaseOwner?: () => string;
	runStep: (input: {
		run: SavedStoryRun;
		stepId: StoryStudioArtifactId;
		budgetStartedAtMs: number;
	}) => Promise<StoryStudioArtifact>;
}): Promise<AdvanceStoryRunResult> {
	const plan = input.plan ?? storyStudioRunPlan;
	const nowMs = input.nowMs ?? (() => Date.now());
	const startedAtMs = nowMs();
	const access = {
		runId: input.runId,
		userId: input.userId,
		presentedToken: input.presentedToken
	};
	const current = await input.runs.read(access);
	if (current.status === 'unavailable')
		return { ok: false, failure: writerRunFailure(current.reason) };
	if (current.status !== 'stored') {
		return {
			ok: false,
			failure: {
				success: false,
				error: { code: 'CONTEST_NOT_FOUND', message: 'That saved run could not be found.' }
			}
		};
	}

	const remainingAt = (atMs: number) =>
		input.budget.maxRunDurationMs - Math.max(0, atMs - startedAtMs);
	const ready = readyStoryRunStepIds(current.run, plan, nowMs());
	const limit = storyRunWaveLimit({
		readyCount: ready.length,
		remainingMs: remainingAt(nowMs()),
		minimumRemainingMs: input.budget.minimumRemainingMs
	});
	if (limit === 0) {
		return finish(current.run, [], nowMs(), plan);
	}

	const leaseOwner = (input.createLeaseOwner ?? randomUUID)();
	const leased = await input.runs.lease({
		...access,
		stepIds: ready.slice(0, limit),
		leaseOwner,
		nowMs: nowMs(),
		leaseMs: input.leaseMs ?? 120_000
	});
	if (leased.status === 'unavailable')
		return { ok: false, failure: writerRunFailure(leased.reason) };
	if (leased.status !== 'leased') {
		return {
			ok: false,
			failure: {
				success: false,
				error: { code: 'CONTEST_NOT_FOUND', message: 'That saved run could not be found.' }
			}
		};
	}

	const advancedStepIds: StoryStudioArtifactId[] = [];
	let latest = leased.run;

	for (const stepId of leased.leasedStepIds) {
		if (remainingAt(nowMs()) < input.budget.minimumRemainingMs) {
			const released = await input.runs.releaseStep({
				...access,
				stepId,
				leaseOwner,
				nowMs: nowMs()
			});
			if (released.status === 'unavailable') {
				return { ok: false, failure: writerRunFailure(released.reason), run: latest };
			}
			if (released.status === 'saved') latest = released.run;
			continue;
		}

		let artifact: StoryStudioArtifact;
		try {
			artifact = await input.runStep({
				run: latest,
				stepId,
				budgetStartedAtMs: startedAtMs
			});
		} catch (cause) {
			artifact = failedClosedArtifact(stepId, cause);
		}

		if (isLiveRunBudgetLock(artifact)) {
			const released = await input.runs.releaseStep({
				...access,
				stepId,
				leaseOwner,
				nowMs: nowMs()
			});
			if (released.status === 'saved') latest = released.run;
			continue;
		}

		const saved = await input.runs.saveStep({
			...access,
			stepId,
			leaseOwner,
			nowMs: nowMs(),
			artifact
		});
		if (saved.status === 'unavailable') {
			return { ok: false, failure: writerRunFailure(saved.reason), run: latest };
		}
		if (saved.status === 'not-found') {
			return {
				ok: false,
				failure: {
					success: false,
					error: { code: 'CONTEST_NOT_FOUND', message: 'That saved run could not be found.' }
				},
				run: latest
			};
		}
		if (saved.status === 'saved') {
			latest = saved.run;
			advancedStepIds.push(stepId);
		}
	}

	return finish(latest, advancedStepIds, nowMs(), plan);
}

export function isLiveRunBudgetLock(artifact: StoryStudioArtifact): boolean {
	return artifact.status === 'locked' && artifact.nextAction?.label === 'Retry Story Studio';
}

function finish(
	run: SavedStoryRun,
	advancedStepIds: StoryStudioArtifactId[],
	nowMs: number,
	plan: readonly StoryStudioRunPlanStep[]
): AdvanceStoryRunResultOk {
	const canContinue = storyRunHasReadyStep(run, plan, nowMs);
	return {
		ok: true,
		run,
		studio: toStoryStudioRun(run, new Date(nowMs)),
		advancedStepIds,
		canContinue,
		chain: advancedStepIds.length > 0 && canContinue
	};
}

function failedClosedArtifact(stepId: StoryStudioArtifactId, cause: unknown): StoryStudioArtifact {
	const message = cause instanceof Error ? cause.message : 'The live module failed.';
	return {
		id: stepId,
		label: storyStudioArtifactLabels[stepId],
		status: 'failed',
		summary: message.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[redacted-url]'),
		issues: [
			{
				code: 'PROVIDER_UNAVAILABLE',
				message: 'The live module failed before it could return a story artifact.',
				severity: 'error'
			}
		],
		availability: 'live'
	};
}
