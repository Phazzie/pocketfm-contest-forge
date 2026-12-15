// Created: 2026-12-13

import type {
	ContestBriefPinRequest,
	ContestBriefStoreResult
} from '#lib/core/contracts/contestBriefStoreContract.js';

export interface ContestBriefStorePort {
	pinCurrent(request: ContestBriefPinRequest): Promise<ContestBriefStoreResult>;
	readPin(requestId: string): Promise<ContestBriefStoreResult>;
}

export type OpenedContestBriefStore =
	| { port: ContestBriefStorePort }
	| Extract<ContestBriefStoreResult, { status: 'unavailable' }>;
