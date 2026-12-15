// Created: 2026-12-15

import type {
	StoryStudioArtifact,
	StoryStudioArtifactId
} from '#lib/core/contracts/storyStudioContract.js';
import type {
	SavedStoryRun,
	StoryRunFailureReason,
	StoryRunSummary
} from '#lib/core/contracts/storyRunContract.js';

export interface StoryRunAccessQuery {
	runId: string;
	userId: string | null;
	presentedToken: string | null;
}

export interface StoryRunListQuery {
	userId: string | null;
}

export interface StoryRunLeaseCommand extends StoryRunAccessQuery {
	stepIds: readonly StoryStudioArtifactId[];
	leaseOwner: string;
	nowMs: number;
	leaseMs: number;
}

export interface StoryRunSaveStepCommand extends StoryRunAccessQuery {
	stepId: StoryStudioArtifactId;
	leaseOwner: string;
	nowMs: number;
	artifact: StoryStudioArtifact;
}

export interface StoryRunReleaseCommand extends StoryRunAccessQuery {
	stepId: StoryStudioArtifactId;
	leaseOwner: string;
	nowMs: number;
}

export type StoryRunStoreResult =
	| { status: 'stored'; run: SavedStoryRun }
	| { status: 'not-found' }
	| { status: 'unavailable'; reason: StoryRunFailureReason; cause?: unknown };

export interface StoryRunStartAccess {
	cookieToken: string;
	presentedToken: string | null;
}

export type StoryRunStartResult =
	| Extract<StoryRunStoreResult, { status: 'stored' | 'unavailable' }>
	| { status: 'credential'; runId: string; cookieToken: string };

export type StoryRunListResult =
	| { status: 'listed'; runs: StoryRunSummary[] }
	| { status: 'unavailable'; reason: StoryRunFailureReason; cause?: unknown };

export type StoryRunLeaseResult =
	| { status: 'leased'; run: SavedStoryRun; leasedStepIds: StoryStudioArtifactId[] }
	| { status: 'not-found' }
	| { status: 'unavailable'; reason: StoryRunFailureReason; cause?: unknown };

export type StoryRunSaveResult =
	| { status: 'saved'; run: SavedStoryRun }
	| { status: 'lease-lost' }
	| { status: 'not-found' }
	| { status: 'unavailable'; reason: StoryRunFailureReason; cause?: unknown };

export type StoryRunDeleteResult =
	| { status: 'deleted' }
	| { status: 'not-found' }
	| { status: 'unavailable'; reason: StoryRunFailureReason; cause?: unknown };

export interface StoryRunPort {
	start(run: SavedStoryRun, access: StoryRunStartAccess): Promise<StoryRunStartResult>;
	read(query: StoryRunAccessQuery): Promise<StoryRunStoreResult>;
	list(query: StoryRunListQuery): Promise<StoryRunListResult>;
	lease(command: StoryRunLeaseCommand): Promise<StoryRunLeaseResult>;
	saveStep(command: StoryRunSaveStepCommand): Promise<StoryRunSaveResult>;
	releaseStep(command: StoryRunReleaseCommand): Promise<StoryRunSaveResult>;
	delete(query: StoryRunAccessQuery): Promise<StoryRunDeleteResult>;
}

export type OpenedStoryRun =
	| { port: StoryRunPort }
	| Extract<StoryRunStoreResult, { status: 'unavailable' }>;
