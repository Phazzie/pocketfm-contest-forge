// Created: 2026-12-15

import { createHash, timingSafeEqual } from 'node:crypto';
import type {
	ContestBrief,
	ForgeRequest,
	MechanismId
} from '#lib/core/contracts/contestForgeContract.js';
import {
	createContestFreshnessFromBrief,
	storyStudioArtifactIds,
	storyStudioArtifactLabels,
	summarizeStoryStudioArtifacts,
	type StoryStudioArtifact,
	type StoryStudioArtifactId,
	type StoryStudioArtifactStatus,
	type StoryStudioRun
} from '#lib/core/contracts/storyStudioContract.js';
import {
	notShippedStoryStudioSummary,
	type StoryStudioRunPlanStep
} from '#lib/core/domain/storyStudioRunPlan.js';

export const storyRunWaveMaxSteps = 2;
export const storyRunLibraryLimit = 24;

export const storyRunStepStatuses = [
	'pending',
	'running',
	'accepted',
	'rejected',
	'failed',
	'locked'
] as const;

export type StoryRunStepStatus = (typeof storyRunStepStatuses)[number];

export const storyRunStatuses = ['started', 'advancing', 'complete', 'needs-writer'] as const;

export type StoryRunStatus = (typeof storyRunStatuses)[number];

export type StoryRunFailureReason =
	| 'store-not-configured'
	| 'store-unreachable'
	| 'run-table-missing';

export interface SavedStoryRunStep {
	id: StoryStudioArtifactId;
	status: StoryRunStepStatus;
	attempt: number;
	leaseOwner: string | null;
	leaseExpiresAtMs: number | null;
	artifact: StoryStudioArtifact;
}

export interface SavedStoryRun {
	id: string;
	submissionKey: string;
	ownerUserId: string | null;
	cookieTokenHash: string | null;
	modelId: string;
	provider: string;
	pinnedBriefVersionId: string;
	brief: ContestBrief;
	request: ForgeRequest;
	status: StoryRunStatus;
	createdAt: string;
	steps: SavedStoryRunStep[];
}

export interface StoryRunSummary {
	id: string;
	workingTitle: string;
	pinnedBriefVersionId: string;
	status: StoryRunStatus;
	createdAt: string;
}

export interface StoryRunWaveBudget {
	startedAtMs: number;
	maxRunDurationMs: number;
	minimumRemainingMs: number;
	nowMs: number;
}

export function hashStoryRunCookieToken(token: string): string {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function storyRunTokensMatch(storedHash: string, presentedToken: string): boolean {
	const presented = createHash('sha256').update(presentedToken, 'utf8').digest();
	const stored = Buffer.from(storedHash, 'hex');
	if (stored.length !== presented.length) return false;
	return timingSafeEqual(stored, presented);
}

export function storyRunAllowsViewer(input: {
	ownerUserId: string | null;
	cookieTokenHash: string | null;
	userId: string | null;
	presentedToken: string | null;
}): boolean {
	if (input.ownerUserId) return input.userId === input.ownerUserId;
	if (!input.cookieTokenHash || !input.presentedToken) return false;
	return storyRunTokensMatch(input.cookieTokenHash, input.presentedToken);
}

export function createInitialStoryRunSteps(
	request: ForgeRequest,
	plan: readonly StoryStudioRunPlanStep[]
): SavedStoryRunStep[] {
	const steps = plan.map((step) => {
		if (step.availability === 'not-shipped') {
			return storedStep(step, 'locked', notShippedArtifact(step));
		}

		if (step.mechanismId && !request.selectedMechanisms.includes(step.mechanismId)) {
			return storedStep(step, 'locked', deselectedArtifact(step));
		}

		return storedStep(step, 'pending', waitingArtifact(step));
	});

	return lockStepsBehindLockedDependencies(steps, plan);
}

export function readyStoryRunStepIds(
	run: SavedStoryRun,
	plan: readonly StoryStudioRunPlanStep[],
	nowMs = Date.now()
): StoryStudioArtifactId[] {
	const byId = new Map(run.steps.map((step) => [step.id, step]));

	return plan.flatMap((planned) => {
		const step = byId.get(planned.id);
		if (!step || planned.availability !== 'live' || !stepCanRun(step, nowMs)) return [];
		if (planned.mechanismId && !run.request.selectedMechanisms.includes(planned.mechanismId)) {
			return [];
		}

		const dependenciesAccepted = planned.dependsOn.every((dependency) => {
			return byId.get(dependency)?.status === 'accepted';
		});

		return dependenciesAccepted ? [planned.id] : [];
	});
}

function stepCanRun(step: SavedStoryRunStep, nowMs: number): boolean {
	if (step.status === 'pending') return true;
	return (
		step.status === 'running' && step.leaseExpiresAtMs !== null && step.leaseExpiresAtMs <= nowMs
	);
}

export function storyRunWaveLimit(input: {
	readyCount: number;
	remainingMs: number;
	minimumRemainingMs: number;
	maxWave?: number;
}): number {
	const maxWave = input.maxWave ?? storyRunWaveMaxSteps;
	if (input.readyCount <= 0 || input.remainingMs < input.minimumRemainingMs || maxWave <= 0) {
		return 0;
	}

	const fits = Math.floor(input.remainingMs / input.minimumRemainingMs);
	return Math.min(input.readyCount, maxWave, fits);
}

export function storyRunStatusFromSteps(steps: readonly SavedStoryRunStep[]): StoryRunStatus {
	const openSteps = steps.filter((step) => step.status !== 'locked');
	if (openSteps.length > 0 && openSteps.every((step) => step.status === 'accepted'))
		return 'complete';
	if (openSteps.some((step) => step.status === 'failed' || step.status === 'rejected')) {
		return 'needs-writer';
	}
	if (openSteps.some((step) => step.status === 'accepted' || step.status === 'running')) {
		return 'advancing';
	}
	return 'started';
}

export function storyRunHasReadyStep(
	run: SavedStoryRun,
	plan: readonly StoryStudioRunPlanStep[],
	nowMs = Date.now()
): boolean {
	return readyStoryRunStepIds(run, plan, nowMs).length > 0;
}

export function toStoryStudioRun(run: SavedStoryRun, now = new Date()): StoryStudioRun {
	const artifacts = run.steps.map((step) => step.artifact);

	return {
		generationMode: 'live-ai',
		mode: 'production',
		brief: run.brief,
		pinnedBriefVersionId: run.pinnedBriefVersionId,
		requestedAt: run.createdAt,
		artifacts,
		qualitySummary: summarizeStoryStudioArtifacts(artifacts),
		contestFreshness: createContestFreshnessFromBrief(run.brief, now),
		trackingEvents: artifacts.flatMap((artifact) => artifact.result?.trackingEvents ?? [])
	};
}

export function toStoryRunSummary(run: SavedStoryRun): StoryRunSummary {
	return {
		id: run.id,
		workingTitle: run.request.seed.workingTitle,
		pinnedBriefVersionId: run.pinnedBriefVersionId,
		status: run.status,
		createdAt: run.createdAt
	};
}

export function isStoryStudioArtifactStatus(value: string): value is StoryStudioArtifactStatus {
	return (
		value === 'locked' ||
		value === 'running' ||
		value === 'accepted' ||
		value === 'rejected' ||
		value === 'failed' ||
		value === 'stale'
	);
}

export function isStoryRunStepStatus(value: string): value is StoryRunStepStatus {
	return storyRunStepStatuses.includes(value as StoryRunStepStatus);
}

function lockStepsBehindLockedDependencies(
	steps: SavedStoryRunStep[],
	plan: readonly StoryStudioRunPlanStep[]
): SavedStoryRunStep[] {
	const byId = new Map(steps.map((step) => [step.id, step]));
	let changed = true;

	while (changed) {
		changed = false;
		for (const planned of plan) {
			const step = byId.get(planned.id);
			if (!step || step.status !== 'pending') continue;
			const blocking = planned.dependsOn
				.map((dependency) => byId.get(dependency))
				.find((dependency) => dependency?.status === 'locked');
			if (!blocking) continue;
			byId.set(
				planned.id,
				storedStep(planned, 'locked', blockedByDependencyArtifact(planned, blocking))
			);
			changed = true;
		}
	}

	return plan.flatMap((planned) => {
		const step = byId.get(planned.id);
		return step ? [step] : [];
	});
}

function blockedByDependencyArtifact(
	step: StoryStudioRunPlanStep,
	blocking: SavedStoryRunStep
): StoryStudioArtifact {
	const label = storyStudioArtifactLabels[step.id];
	return {
		id: step.id,
		label,
		status: 'locked',
		summary: `${label} is locked because ${blocking.artifact.label} is locked and cannot be accepted.`,
		issues: [],
		wave: step.wave,
		availability: 'live',
		nextAction: {
			label: 'Dependency is off',
			reason: `${blocking.artifact.label} stays locked, so this step does not wait forever and does not call a model.`,
			retryable: false
		}
	};
}

function storedStep(
	step: StoryStudioRunPlanStep,
	status: StoryRunStepStatus,
	artifact: StoryStudioArtifact
): SavedStoryRunStep {
	return {
		id: step.id,
		status,
		attempt: 0,
		leaseOwner: null,
		leaseExpiresAtMs: null,
		artifact
	};
}

function waitingArtifact(step: StoryStudioRunPlanStep): StoryStudioArtifact {
	const label = storyStudioArtifactLabels[step.id];

	return {
		id: step.id,
		label,
		status: 'locked',
		summary: `${label} is waiting for the next wave.`,
		issues: [],
		wave: step.wave,
		availability: 'live',
		nextAction: {
			label: 'Continue',
			reason: 'This step runs on the next wave. Opening the run does not call the model.',
			retryable: true
		}
	};
}

function deselectedArtifact(step: StoryStudioRunPlanStep): StoryStudioArtifact {
	const label = storyStudioArtifactLabels[step.id];

	return {
		id: step.id,
		label,
		status: 'locked',
		summary: `${label} is locked because its mechanism is not selected.`,
		issues: [],
		wave: step.wave,
		availability: 'live',
		nextAction: {
			label: deselectedActionLabel(step.mechanismId),
			reason: `${label} stays locked until that mechanism is selected. It does not call a model.`,
			retryable: true
		}
	};
}

function deselectedActionLabel(mechanismId: MechanismId | null): string {
	if (!mechanismId) return 'Select a mechanism';
	return `Select ${mechanismId.replaceAll('-', ' ')}`;
}

function notShippedArtifact(step: StoryStudioRunPlanStep): StoryStudioArtifact {
	return {
		id: step.id,
		label: storyStudioArtifactLabels[step.id],
		status: 'locked',
		summary: notShippedStoryStudioSummary(step),
		issues: [],
		wave: step.wave,
		availability: 'not-shipped',
		nextAction: {
			label: 'Live module not shipped',
			reason: 'This step stays in the Story Studio run order and does not generate yet.',
			retryable: false
		}
	};
}

export function isKnownStoryRunArtifactId(value: string): value is StoryStudioArtifactId {
	return storyStudioArtifactIds.includes(value as StoryStudioArtifactId);
}
