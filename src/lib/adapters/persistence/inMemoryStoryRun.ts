// Created: 2026-12-15

import {
	storyRunAllowsViewer,
	storyRunTokensMatch,
	storyRunStatusFromSteps,
	toStoryRunSummary,
	type SavedStoryRun,
	type SavedStoryRunStep,
	type StoryRunStepStatus
} from '#lib/core/contracts/storyRunContract.js';
import type {
	StoryStudioArtifactId,
	StoryStudioArtifactStatus
} from '#lib/core/contracts/storyStudioContract.js';
import type {
	StoryRunAccessQuery,
	StoryRunDeleteResult,
	StoryRunLeaseCommand,
	StoryRunLeaseResult,
	StoryRunListQuery,
	StoryRunListResult,
	StoryRunPort,
	StoryRunReleaseCommand,
	StoryRunSaveResult,
	StoryRunSaveStepCommand,
	StoryRunStartAccess,
	StoryRunStartResult,
	StoryRunStoreResult
} from '#lib/core/ports/storyRunPort.js';

export class InMemoryStoryRun implements StoryRunPort {
	private readonly byId = new Map<string, SavedStoryRun>();
	private readonly bySubmission = new Map<string, string>();
	private readonly tokenById = new Map<string, string>();

	async start(run: SavedStoryRun, access: StoryRunStartAccess): Promise<StoryRunStartResult> {
		const existingId = this.bySubmission.get(run.submissionKey);
		if (existingId) {
			const existing = this.byId.get(existingId);
			const token = this.tokenById.get(existingId);
			if (!existing || !token) return { status: 'unavailable', reason: 'store-unreachable' };
			if (!sameOwner(existing, run)) return { status: 'unavailable', reason: 'store-unreachable' };
			if (existing.steps.length === 0 && run.steps.length > 0) {
				existing.steps = cloneRun(run).steps;
				existing.status = storyRunStatusFromSteps(existing.steps);
			}
			if (existing.ownerUserId) return { status: 'stored', run: cloneRun(existing) };
			if (
				access.presentedToken &&
				existing.cookieTokenHash &&
				storyRunTokensMatch(existing.cookieTokenHash, access.presentedToken)
			) {
				return { status: 'stored', run: cloneRun(existing) };
			}
			return { status: 'credential', runId: existing.id, cookieToken: token };
		}

		const stored = cloneRun(run);
		this.byId.set(stored.id, stored);
		this.bySubmission.set(stored.submissionKey, stored.id);
		this.tokenById.set(stored.id, access.cookieToken);
		return { status: 'stored', run: cloneRun(stored) };
	}

	async read(query: StoryRunAccessQuery): Promise<StoryRunStoreResult> {
		const run = this.authorized(query);
		return run ? { status: 'stored', run: cloneRun(run) } : { status: 'not-found' };
	}

	async list(query: StoryRunListQuery): Promise<StoryRunListResult> {
		if (!query.userId) return { status: 'listed', runs: [] };

		const runs = [...this.byId.values()]
			.filter((run) => run.ownerUserId === query.userId)
			.map((run) => toStoryRunSummary(run));
		return { status: 'listed', runs };
	}

	async lease(command: StoryRunLeaseCommand): Promise<StoryRunLeaseResult> {
		const run = this.authorized(command);
		if (!run) return { status: 'not-found' };

		const wanted = new Set(command.stepIds);
		const leasedStepIds: StoryStudioArtifactId[] = [];

		for (const step of run.steps) {
			if (!wanted.has(step.id)) continue;
			if (!leaseable(step, command.nowMs)) continue;
			step.status = 'running';
			step.attempt += 1;
			step.leaseOwner = command.leaseOwner;
			step.leaseExpiresAtMs = command.nowMs + command.leaseMs;
			step.artifact = {
				...step.artifact,
				status: 'running',
				summary: `${step.artifact.label} is running.`
			};
			leasedStepIds.push(step.id);
		}

		run.status = storyRunStatusFromSteps(run.steps);
		return { status: 'leased', run: cloneRun(run), leasedStepIds };
	}

	async saveStep(command: StoryRunSaveStepCommand): Promise<StoryRunSaveResult> {
		const run = this.authorized(command);
		if (!run) return { status: 'not-found' };
		const step = run.steps.find((candidate) => candidate.id === command.stepId);
		if (!step || step.leaseOwner !== command.leaseOwner) return { status: 'lease-lost' };
		if (step.leaseExpiresAtMs === null || step.leaseExpiresAtMs <= command.nowMs) {
			return { status: 'lease-lost' };
		}

		step.artifact = command.artifact;
		step.status = stepStatusFromArtifact(command.artifact.status);
		step.leaseOwner = null;
		step.leaseExpiresAtMs = null;
		run.status = storyRunStatusFromSteps(run.steps);
		return { status: 'saved', run: cloneRun(run) };
	}

	async releaseStep(command: StoryRunReleaseCommand): Promise<StoryRunSaveResult> {
		const run = this.authorized(command);
		if (!run) return { status: 'not-found' };
		const step = run.steps.find((candidate) => candidate.id === command.stepId);
		if (!step || step.leaseOwner !== command.leaseOwner) return { status: 'lease-lost' };
		if (step.leaseExpiresAtMs !== null && step.leaseExpiresAtMs <= command.nowMs) {
			return { status: 'lease-lost' };
		}

		step.status = 'pending';
		step.leaseOwner = null;
		step.leaseExpiresAtMs = null;
		step.artifact = {
			...step.artifact,
			status: 'locked',
			summary: `${step.artifact.label} is waiting for the next wave.`
		};
		run.status = storyRunStatusFromSteps(run.steps);
		return { status: 'saved', run: cloneRun(run) };
	}

	async delete(query: StoryRunAccessQuery): Promise<StoryRunDeleteResult> {
		const run = this.authorized(query);
		if (!run) return { status: 'not-found' };
		this.byId.delete(run.id);
		this.bySubmission.delete(run.submissionKey);
		this.tokenById.delete(run.id);
		return { status: 'deleted' };
	}

	private authorized(query: StoryRunAccessQuery): SavedStoryRun | undefined {
		const run = this.byId.get(query.runId);
		if (!run) return undefined;
		return storyRunAllowsViewer({
			ownerUserId: run.ownerUserId,
			cookieTokenHash: run.cookieTokenHash,
			userId: query.userId,
			presentedToken: query.presentedToken
		})
			? run
			: undefined;
	}
}

function sameOwner(existing: SavedStoryRun, incoming: SavedStoryRun): boolean {
	return existing.ownerUserId === incoming.ownerUserId;
}

function leaseable(step: SavedStoryRunStep, nowMs: number): boolean {
	if (step.status === 'pending') return true;
	return (
		step.status === 'running' && step.leaseExpiresAtMs !== null && step.leaseExpiresAtMs <= nowMs
	);
}

function cloneRun(run: SavedStoryRun): SavedStoryRun {
	return structuredClone(run);
}

function stepStatusFromArtifact(status: StoryStudioArtifactStatus): StoryRunStepStatus {
	if (status === 'stale') return 'failed';
	return status;
}
