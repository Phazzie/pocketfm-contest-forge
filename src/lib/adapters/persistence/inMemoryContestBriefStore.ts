// Created: 2026-12-13

import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefCurrentResult,
	ContestBriefPin,
	ContestBriefPinRequest,
	ContestBriefReadAttemptsResult,
	ContestBriefRecordAttemptResult,
	ContestBriefRefreshAttempt,
	ContestBriefSaveVersionResult,
	ContestBriefStoreResult
} from '#lib/core/contracts/contestBriefStoreContract.js';
import type { ContestBriefStorePort } from '#lib/core/ports/contestBriefStorePort.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';

export class InMemoryContestBriefStore implements ContestBriefStorePort {
	private readonly current = new Map<ContestGenre, ContestBrief>();
	private readonly versions = new Map<string, ContestBrief>();
	private readonly pins = new Map<string, ContestBriefPin>();
	private readonly attempts: ContestBriefRefreshAttempt[] = [];

	constructor(briefs: ContestBrief[] = contestBriefs) {
		for (const brief of briefs) {
			this.current.set(brief.id, brief);
			this.versions.set(versionKey(brief.id, brief.versionId), brief);
		}
	}

	async pinCurrent(request: ContestBriefPinRequest): Promise<ContestBriefStoreResult> {
		const requestId = request.requestId.trim();
		if (!requestId) return { status: 'unavailable', reason: 'store-unreachable' };

		const existing = this.pins.get(requestId);
		if (existing) {
			if (existing.lane !== request.lane) {
				return { status: 'unavailable', reason: 'store-unreachable' };
			}
			return { status: 'pinned', pin: existing };
		}

		const brief = this.current.get(request.lane);
		if (!brief) return { status: 'missing' };

		const pin: ContestBriefPin = {
			requestId,
			lane: request.lane,
			versionId: brief.versionId,
			brief
		};
		this.pins.set(requestId, pin);
		return { status: 'pinned', pin };
	}

	async readPin(requestId: string): Promise<ContestBriefStoreResult> {
		const pin = this.pins.get(requestId.trim());
		return pin ? { status: 'pinned', pin } : { status: 'missing' };
	}

	async readCurrent(lane: ContestGenre): Promise<ContestBriefCurrentResult> {
		const brief = this.current.get(lane);
		return brief ? { status: 'current', brief } : { status: 'missing' };
	}

	async saveVersion(brief: ContestBrief): Promise<ContestBriefSaveVersionResult> {
		const current = this.current.get(brief.id);
		if (this.versions.has(versionKey(brief.id, brief.versionId))) {
			if (!current) return { status: 'unavailable', reason: 'store-unreachable' };
			return { status: 'unchanged', brief: current };
		}

		const stored = structuredClone(brief);
		this.versions.set(versionKey(stored.id, stored.versionId), stored);
		this.current.set(stored.id, stored);
		return { status: 'saved', brief: stored };
	}

	async recordRefreshAttempt(
		attempt: ContestBriefRefreshAttempt
	): Promise<ContestBriefRecordAttemptResult> {
		if (!attempt.url.trim()) return { status: 'unavailable', reason: 'store-unreachable' };

		const stored = structuredClone(attempt);
		const existing = this.attempts.find((item) => item.attemptId === stored.attemptId);
		if (existing) return { status: 'recorded', attempt: existing };
		this.attempts.push(stored);
		return { status: 'recorded', attempt: stored };
	}

	async readRefreshAttempts(lane: ContestGenre): Promise<ContestBriefReadAttemptsResult> {
		return {
			status: 'recorded',
			attempts: this.attempts
				.filter((attempt) => attempt.lane === lane)
				.map((attempt) => structuredClone(attempt))
		};
	}
}

function versionKey(lane: ContestGenre, versionId: string): string {
	return `${lane}\0${versionId}`;
}
