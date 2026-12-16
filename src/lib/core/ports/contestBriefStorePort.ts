// Created: 2026-12-13

import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefCurrentResult,
	ContestBriefPinRequest,
	ContestBriefReadAttemptsResult,
	ContestBriefRecordAttemptResult,
	ContestBriefRefreshAttempt,
	ContestBriefSaveVersionResult,
	ContestBriefStoreResult
} from '#lib/core/contracts/contestBriefStoreContract.js';

export interface ContestBriefStorePort {
	pinCurrent(request: ContestBriefPinRequest): Promise<ContestBriefStoreResult>;
	readPin(requestId: string): Promise<ContestBriefStoreResult>;
	readCurrent(lane: ContestGenre): Promise<ContestBriefCurrentResult>;
	saveVersion(brief: ContestBrief): Promise<ContestBriefSaveVersionResult>;
	recordRefreshAttempt(
		attempt: ContestBriefRefreshAttempt
	): Promise<ContestBriefRecordAttemptResult>;
	readRefreshAttempts(lane: ContestGenre): Promise<ContestBriefReadAttemptsResult>;
}

export type OpenedContestBriefStore =
	| { port: ContestBriefStorePort }
	| Extract<ContestBriefStoreResult, { status: 'unavailable' }>;
